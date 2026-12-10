// scrape: trae el catálogo de una tienda a partir de su sitemap y de los datos estructurados que cada página publica
// para los buscadores (JSON-LD de schema.org `Product`: nombre, precio, precio tachado, imagen, disponibilidad).
//
//	go run ./marketplace/scrape -sitemap https://www.pullman.com.co/sitemap.xml -out marketplace/data/pullman.json
//
// Cortesía con la tienda: respeta los `Disallow` de su robots.txt (para todo agente), pide de a una página con una
// pausa entre pedidos y se identifica como prototipo. Una página sin `Product` (una categoría, una política) se salta.
// Lo que escribe es un archivo local; no toca ninguna base.
package main

import (
	"encoding/json"
	"encoding/xml"
	"errors"
	"flag"
	"fmt"
	"html"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

const userAgent = "Mozilla/5.0 (compatible; marketplace-prototype/0.1)"

type product struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description,omitempty"`
	Price       int64  `json:"price"`
	ListPrice   int64  `json:"listPrice,omitempty"`
	Image       string `json:"image,omitempty"`
	URL         string `json:"url"`
	Category    string `json:"category,omitempty"`
	InStock     bool   `json:"inStock"`
	Kind        string `json:"kind"`
	Variants    int    `json:"variants,omitempty"`
}

type output struct {
	Source    string    `json:"source"`
	FetchedAt string    `json:"fetchedAt"`
	Pages     int       `json:"pages"`
	Products  []product `json:"products"`
}

var client = &http.Client{Timeout: 20 * time.Second}

func get(u string) ([]byte, error) {
	req, _ := http.NewRequest("GET", u, nil)
	req.Header.Set("User-Agent", userAgent)
	res, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("%s: HTTP %d", u, res.StatusCode)
	}
	return io.ReadAll(io.LimitReader(res.Body, 8<<20))
}

// disallowed: los prefijos que robots.txt prohíbe a todos los agentes (`User-agent: *` o sin grupo).
func disallowed(base *url.URL) []string {
	raw, err := get(base.Scheme + "://" + base.Host + "/robots.txt")
	if err != nil {
		return nil
	}
	var out []string
	applies := true
	for _, line := range strings.Split(string(raw), "\n") {
		line = strings.TrimSpace(strings.SplitN(line, "#", 2)[0])
		k, v, ok := strings.Cut(line, ":")
		if !ok {
			continue
		}
		k, v = strings.ToLower(strings.TrimSpace(k)), strings.TrimSpace(v)
		switch k {
		case "user-agent":
			applies = v == "*"
		case "disallow":
			if applies && v != "" {
				out = append(out, v)
			}
		}
	}
	return out
}

func allowed(u *url.URL, rules []string) bool {
	path := u.EscapedPath()
	if u.RawQuery != "" {
		path += "?" + u.RawQuery
	}
	for _, r := range rules {
		if strings.HasPrefix(path, r) {
			return false
		}
	}
	return true
}

var ldScript = regexp.MustCompile(`(?s)<script[^>]*application/ld\+json[^>]*>(.*?)</script>`)

// products: los `Product` y `ProductGroup` de los JSON-LD de una página (sueltos, en lista o en `@graph`). Las
// variantes de un grupo (`hasVariant`) no se recorren aparte: el grupo es UN producto (ver groupProduct).
func products(page []byte) []map[string]any {
	var out []map[string]any
	var walk func(v any)
	walk = func(v any) {
		switch x := v.(type) {
		case []any:
			for _, e := range x {
				walk(e)
			}
		case map[string]any:
			if t, _ := x["@type"].(string); t == "Product" || t == "ProductGroup" {
				out = append(out, x)
			}
			if g, ok := x["@graph"]; ok {
				walk(g)
			}
		}
	}
	for _, m := range ldScript.FindAllSubmatch(page, -1) {
		var v any
		if json.Unmarshal(m[1], &v) == nil {
			walk(v)
		}
	}
	return out
}

func amount(v any) int64 {
	s := strings.TrimSpace(fmt.Sprint(v))
	f, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return 0
	}
	return int64(f)
}

func first(v any) string {
	switch x := v.(type) {
	case string:
		return x
	case []any:
		if len(x) > 0 {
			return first(x[0])
		}
	case map[string]any:
		return first(x["url"])
	}
	return ""
}

// kind: el tipo de producto, por palabras del nombre, para el ícono de la tarjeta.
func kind(name string) string {
	n := strings.ToLower(name)
	for _, k := range []struct{ word, kind string }{
		{"colch", "bed"}, {"cama", "bed"}, {"base", "bed"}, {"sof", "sofa"}, {"sala", "sofa"}, {"comedor", "table"},
		{"mesa", "table"}, {"almohada", "pillow"}, {"plum", "bedding"}, {"sábana", "bedding"}, {"sabana", "bedding"},
		{"protector", "bedding"}, {"duvet", "bedding"}, {"cobija", "bedding"}, {"cojín", "bedding"},
	} {
		if strings.Contains(n, k.word) {
			return k.kind
		}
	}
	return "home"
}

// groupProduct: un `ProductGroup` (el mismo mueble en varios colores o tamaños) como UN producto, con el precio de su
// variante más barata —el «desde» que muestra la tienda— y cuántas variantes tiene.
func groupProduct(g map[string]any, pageURL string) (product, error) {
	variants, _ := g["hasVariant"].([]any)
	var best product
	n := 0
	for _, v := range variants {
		vm, ok := v.(map[string]any)
		if !ok {
			continue
		}
		p, err := toProduct(vm, pageURL)
		if err != nil {
			continue
		}
		n++
		if best.Price == 0 || p.Price < best.Price {
			best = p
		}
	}
	if n == 0 {
		return product{}, errors.New("grupo sin variantes con precio")
	}
	best.Name = html.UnescapeString(fmt.Sprint(g["name"]))
	if d, ok := g["description"].(string); ok && strings.TrimSpace(d) != "" {
		best.Description = strings.TrimSpace(html.UnescapeString(d))
	}
	if id := fmt.Sprint(g["productGroupID"]); id != "" && id != "<nil>" {
		best.ID = id
	}
	if u, _ := g["url"].(string); u != "" {
		best.URL = u
	} else {
		best.URL = pageURL
	}
	if img := first(g["image"]); img != "" {
		best.Image = img
	}
	best.Kind = kind(best.Name)
	best.Variants = n
	best.InStock = false
	for _, v := range variants {
		if vm, ok := v.(map[string]any); ok {
			if p, err := toProduct(vm, pageURL); err == nil && p.InStock {
				best.InStock = true
			}
		}
	}
	return best, nil
}

func toProduct(p map[string]any, pageURL string) (product, error) {
	if t, _ := p["@type"].(string); t == "ProductGroup" {
		return groupProduct(p, pageURL)
	}
	offers, _ := p["offers"].(map[string]any)
	if list, ok := p["offers"].([]any); ok && len(list) > 0 {
		offers, _ = list[0].(map[string]any)
	}
	if offers == nil {
		return product{}, errors.New("sin offers")
	}
	price := amount(offers["price"])
	if price <= 0 {
		price = amount(offers["lowPrice"])
	}
	if price <= 0 {
		return product{}, errors.New("sin precio")
	}
	if cur, _ := offers["priceCurrency"].(string); cur != "" && cur != "COP" {
		return product{}, fmt.Errorf("moneda %s", cur)
	}
	var list int64
	if spec, ok := offers["priceSpecification"].(map[string]any); ok {
		list = amount(spec["price"])
	}
	if list <= price {
		list = 0
	}
	name := html.UnescapeString(fmt.Sprint(p["name"]))
	desc := ""
	if d, ok := p["description"].(string); ok {
		desc = strings.TrimSpace(html.UnescapeString(d))
	}
	u := first(offers["url"])
	if u == "" {
		u = pageURL
	}
	parsed, _ := url.Parse(u)
	category := ""
	if parsed != nil {
		if parts := strings.Split(strings.Trim(parsed.Path, "/"), "/"); len(parts) > 1 {
			category = parts[0]
		}
	}
	id := fmt.Sprint(p["sku"])
	if id == "" || id == "<nil>" {
		id = strings.Trim(parsed.Path, "/")
	}
	avail, _ := offers["availability"].(string)
	return product{ID: id, Name: name, Description: desc, Price: price, ListPrice: list, Image: first(p["image"]), URL: u,
		Category: category, InStock: avail == "" || strings.HasSuffix(avail, "InStock"), Kind: kind(name)}, nil
}

func main() {
	sitemap := flag.String("sitemap", "", "la URL del sitemap.xml de la tienda")
	out := flag.String("out", "", "el archivo JSON que se escribe")
	pause := flag.Duration("pause", 700*time.Millisecond, "la pausa entre una página y la siguiente")
	limit := flag.Int("limit", 0, "a lo sumo cuántas páginas (0: todas)")
	flag.Parse()
	if *sitemap == "" || *out == "" {
		log.Fatal("uso: scrape -sitemap <url del sitemap.xml> -out <archivo.json>")
	}
	base, err := url.Parse(*sitemap)
	if err != nil {
		log.Fatal(err)
	}
	raw, err := get(*sitemap)
	if err != nil {
		log.Fatal(err)
	}
	var set struct {
		URLs []struct {
			Loc string `xml:"loc"`
		} `xml:"url"`
	}
	if err := xml.Unmarshal(raw, &set); err != nil {
		log.Fatalf("el sitemap no es un urlset: %v", err)
	}
	rules := disallowed(base)
	log.Printf("%d páginas en el sitemap · robots.txt prohíbe %v", len(set.URLs), rules)

	seen := map[string]bool{}
	var found []product
	pages := 0
	for _, e := range set.URLs {
		if *limit > 0 && pages >= *limit {
			break
		}
		u, err := url.Parse(strings.TrimSpace(e.Loc))
		if err != nil || u.Host != base.Host || !allowed(u, rules) {
			continue
		}
		pages++
		page, err := get(u.String())
		time.Sleep(*pause)
		if err != nil {
			log.Printf("  ✗ %v", err)
			continue
		}
		for _, p := range products(page) {
			prod, err := toProduct(p, u.String())
			if err != nil || seen[prod.ID] {
				continue
			}
			seen[prod.ID] = true
			found = append(found, prod)
		}
		if pages%25 == 0 {
			log.Printf("  %d páginas · %d productos", pages, len(found))
		}
	}
	sort.Slice(found, func(i, j int) bool { return found[i].Price < found[j].Price })
	res := output{Source: base.Scheme + "://" + base.Host, FetchedAt: time.Now().Format(time.RFC3339), Pages: pages, Products: found}
	if err := os.MkdirAll(filepath.Dir(*out), 0o755); err != nil {
		log.Fatal(err)
	}
	buf, _ := json.MarshalIndent(res, "", "  ")
	if err := os.WriteFile(*out, append(buf, '\n'), 0o644); err != nil {
		log.Fatal(err)
	}
	log.Printf("listo: %d productos de %d páginas → %s", len(found), pages, *out)
}
