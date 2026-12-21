package main

import (
	"context"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"creditop/my-tools/connectors/atlassian"
	"creditop/my-tools/connectors/env"
	"creditop/my-tools/knowledge"
)

// El registro de lo leído de Confluence (`knowledge/confluence-reviewed.json`) y su comparación viven en
// `knowledge/confluence.go`, que comparten `knowledge check` y el vigía. Acá están los dos verbos de consola:
// `confluence changes` (mirar) y `confluence record` (anotar). El contrato: `knowledge/CLAUDE.md` §«Lo leído de Confluence».

func knowledgeDir() string {
	dir, err := env.Dir()
	if err != nil {
		return "knowledge"
	}
	return filepath.Join(filepath.Dir(dir), "knowledge")
}

func runConfluenceChanges(args []string) int {
	fs := flag.NewFlagSet("confluence changes", flag.ContinueOnError)
	since := fs.String("since", "", "desde esta fecha, AAAA-MM-DD (por defecto, la del último barrido del registro)")
	space := fs.String("space", "", "sólo este espacio, por su clave")
	ledgerPath := fs.String("ledger", "", "el registro (por defecto, knowledge/confluence-reviewed.json)")
	asJSON := fs.Bool("json", false, "en JSON, todas las páginas con su estado y las secciones que respaldan")
	all := fs.Bool("all", false, "también las iguales a lo leído")
	if fs.Parse(args) != nil {
		return 2
	}
	dir := knowledgeDir()
	if *ledgerPath == "" {
		*ledgerPath = filepath.Join(dir, knowledge.LedgerFile)
	}
	ledger, err := knowledge.LoadLedger(*ledgerPath)
	if err != nil {
		return fail(2, "%v", err)
	}
	lib, err := knowledge.Open(dir)
	if err != nil {
		return fail(2, "%v", err)
	}
	cl, code := confluence()
	if cl == nil {
		return code
	}
	r := lib.ConfluenceCheck(context.Background(), cl, ledger, *since, *space)
	if *asJSON {
		if code := printJSON(r); code != 0 {
			return code
		}
	} else {
		fmt.Print(r.Text(*all))
		fmt.Fprintf(os.Stderr, "\n— %s\n", r.Summary())
		fmt.Fprintf(os.Stderr, "  anotar una leída: pg confluence record --id <id> --decision <%s> [--target tema#ancla,…] --note '…'\n",
			strings.Join(knowledge.ReviewDecisions, "|"))
	}
	if r.Error != "" && len(r.Pages) == 0 {
		return 1
	}
	return 0
}

func runConfluenceRecord(args []string) int {
	fs := flag.NewFlagSet("confluence record", flag.ContinueOnError)
	id := fs.String("id", "", "el id de la página")
	decision := fs.String("decision", "", "qué se hizo con ella: "+strings.Join(knowledge.ReviewDecisions, " · "))
	target := fs.String("target", "", "dónde entró: tema#ancla, varias separadas por coma (también cuenta la sección que cita la página por su id)")
	note := fs.String("note", "", "el porqué, en una línea")
	sweep := fs.String("sweep", "", "anota además un barrido de hoy con este alcance (mueve la fecha desde la que se mira)")
	ledgerPath := fs.String("ledger", "", "el registro (por defecto, knowledge/confluence-reviewed.json)")
	if fs.Parse(args) != nil {
		return 2
	}
	if *id == "" && *sweep == "" {
		return fail(2, "falta --id (o --sweep para anotar sólo el barrido)")
	}
	if *id != "" && *decision == "" {
		return fail(2, "falta --decision: %s", strings.Join(knowledge.ReviewDecisions, " · "))
	}
	if *decision != "" && !slicesContains(knowledge.ReviewDecisions, *decision) {
		return fail(2, "--decision %q no es una de: %s", *decision, strings.Join(knowledge.ReviewDecisions, " · "))
	}
	dir := knowledgeDir()
	if *ledgerPath == "" {
		*ledgerPath = filepath.Join(dir, knowledge.LedgerFile)
	}
	ledger, err := knowledge.LoadLedger(*ledgerPath)
	if err != nil {
		return fail(2, "%v", err)
	}
	targets := []string{}
	if *target != "" {
		lib, err := knowledge.Open(dir)
		if err != nil {
			return fail(2, "%v", err)
		}
		for _, t := range strings.Split(*target, ",") {
			t = strings.TrimSpace(t)
			if _, err := lib.Read(t); err != nil {
				return fail(2, "--target %s: %v", t, err) // un ancla mal escrita no se anota
			}
			targets = append(targets, t)
		}
	}
	today := time.Now().Format("2006-01-02")
	if *id != "" {
		cl, code := confluence()
		if cl == nil {
			return code
		}
		ctx := context.Background()
		meta, err := cl.PageMeta(ctx, *id)
		if err != nil {
			return fail(1, "%v", err)
		}
		page, err := cl.ReadPage(ctx, *id)
		if err != nil {
			return fail(1, "%v", err)
		}
		hash := atlassian.PageTextHash(page.Title, page.Body.Storage.Value)
		entry := knowledge.ReviewedPage{
			ID: *id, Title: meta.Title, Space: meta.Space, URL: cl.PageURL(*id), Author: meta.Author,
			Version: meta.Version, ModifiedAt: meta.ModifiedAt, TextSha256: hash, ReadAt: today,
			Decision: *decision, Targets: targets, Note: *note,
		}
		verb := "actualizada"
		if ledger.Upsert(entry) {
			verb = "agregada"
		}
		fmt.Printf("%s %s · v%d · %s · %s\n", verb, *id, entry.Version, entry.Decision, entry.Title)
	}
	if *sweep != "" {
		ledger.Sweeps = append(ledger.Sweeps, knowledge.ReviewSweep{Date: today, Scope: *sweep})
		fmt.Printf("barrido %s: %s\n", today, *sweep)
	}
	if err := ledger.Save(*ledgerPath); err != nil {
		return fail(1, "%v", err)
	}
	return 0
}

func slicesContains(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}
