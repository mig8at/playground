package main

import (
	"log"
	"os"
	"path/filepath"
	"regexp"
	"sort"
)

// La caché guarda cada versión de un archivo de Figma en su carpeta (`<clave>/<versión>/`), y cada vez que el diseñador
// guarda nace otra: nadie borraba las viejas. Medido el 2026-12-17: 1,1 GB, 847 MB de un solo archivo con 8 versiones.
// El visor sólo pide la versión vigente (la que dice Figma), así que de cada archivo quedan las `keepVersions` más
// recientes; la anterior a la vigente queda por si una pestaña abierta todavía la pide. Lo demás de la clave (`fills`,
// `sin-version`) no se toca: no es una versión. Se vuelve a armar desde Figma si hace falta.
const keepVersions = 2

var reVersion = regexp.MustCompile(`^\d+$`)

// pruneVersions borra las versiones viejas de cada archivo de la caché; devuelve cuántas carpetas y bytes liberó.
func pruneVersions(cache string, keep int) (dirs int, bytes int64) {
	keys, err := os.ReadDir(cache)
	if err != nil {
		return 0, 0
	}
	for _, k := range keys {
		if !k.IsDir() {
			continue
		}
		entries, err := os.ReadDir(filepath.Join(cache, k.Name()))
		if err != nil {
			continue
		}
		type version struct {
			path string
			mod  int64
		}
		var versions []version
		for _, e := range entries {
			if !e.IsDir() || !reVersion.MatchString(e.Name()) {
				continue
			}
			if info, err := e.Info(); err == nil {
				versions = append(versions, version{filepath.Join(cache, k.Name(), e.Name()), info.ModTime().UnixNano()})
			}
		}
		if len(versions) <= keep {
			continue
		}
		sort.Slice(versions, func(i, j int) bool { return versions[i].mod > versions[j].mod })
		for _, v := range versions[keep:] {
			n := dirSize(v.path)
			if os.RemoveAll(v.path) == nil {
				dirs++
				bytes += n
			}
		}
	}
	return dirs, bytes
}

func dirSize(dir string) (n int64) {
	_ = filepath.Walk(dir, func(_ string, info os.FileInfo, err error) error {
		if err == nil && !info.IsDir() {
			n += info.Size()
		}
		return nil
	})
	return n
}

// pruneCache corre la poda y la anota en el log.
func pruneCache(cache string) {
	if dirs, bytes := pruneVersions(cache, keepVersions); dirs > 0 {
		log.Printf("visor: caché: %d versiones viejas borradas (%d MB)", dirs, bytes>>20)
	}
}
