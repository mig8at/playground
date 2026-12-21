package atlassian

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net/url"
	"regexp"
	"strings"
	"unicode"
)

// ModifiedPage es una página que la búsqueda por fecha devolvió: lo justo para compararla con lo ya leído.
type ModifiedPage struct {
	ID         string `json:"id"`
	Title      string `json:"title"`
	Space      string `json:"space"`
	Author     string `json:"author"`
	Version    int    `json:"version"`
	ModifiedAt string `json:"modifiedAt"`
}

// maxModified corta la búsqueda: un rango que trae más que esto pide una fecha más reciente o un espacio.
const maxModified = 5000

// ModifiedSince trae las páginas modificadas desde `since` (AAAA-MM-DD), de un espacio o de todos, la más
// reciente primero. Usa la búsqueda CQL vieja (`/wiki/rest/api/content/search`) porque la v2 no filtra por
// fecha. ⚠ Esa búsqueda devuelve de a 100 como mucho y IGNORA `start`: pedir la segunda tanda con
// `start=100` devuelve otra vez la primera. Lo que avanza es el cursor de `_links.next`, que se sigue tal cual.
func (c *Client) ModifiedSince(ctx context.Context, since, space string) ([]ModifiedPage, error) {
	if !regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`).MatchString(since) {
		return nil, fmt.Errorf("la fecha va como AAAA-MM-DD: %q", since)
	}
	cql := fmt.Sprintf(`type=page and lastmodified >= "%s"`, since)
	if space != "" {
		cql += fmt.Sprintf(` and space = "%s"`, strings.ReplaceAll(space, `"`, ""))
	}
	cql += " order by lastmodified desc"
	path := "/wiki/rest/api/content/search?" + url.Values{
		"cql": {cql}, "limit": {"100"}, "expand": {"version,space"},
	}.Encode()
	seen := map[string]bool{}
	var all []ModifiedPage
	for path != "" {
		var out struct {
			Results []struct {
				ID    flexID `json:"id"`
				Title string `json:"title"`
				Space struct {
					Key string `json:"key"`
				} `json:"space"`
				Version struct {
					Number int    `json:"number"`
					When   string `json:"when"`
					By     struct {
						DisplayName string `json:"displayName"`
					} `json:"by"`
				} `json:"version"`
			} `json:"results"`
			Links struct {
				Next string `json:"next"`
			} `json:"_links"`
		}
		if err := c.wiki(ctx, path, nil, &out); err != nil {
			return nil, err
		}
		fresh := 0
		for _, r := range out.Results {
			id := string(r.ID)
			if seen[id] {
				continue
			}
			seen[id], fresh = true, fresh+1
			all = append(all, ModifiedPage{ID: id, Title: r.Title, Space: r.Space.Key,
				Author: r.Version.By.DisplayName, Version: r.Version.Number, ModifiedAt: r.Version.When})
		}
		if len(all) >= maxModified {
			return all, fmt.Errorf("más de %d páginas desde %s: pedí una fecha más reciente o un espacio", maxModified, since)
		}
		// Sin cursor, o con un cursor que no trajo nada nuevo, se terminó (lo segundo evita dar vueltas).
		if out.Links.Next == "" || fresh == 0 {
			break
		}
		path = "/wiki" + out.Links.Next
	}
	return all, nil
}

// lineBreaks son los cortes de línea que reconoce `str.splitlines` de Python: la huella del registro se
// calculó así el 2026-12-21 y tiene que dar lo mismo desde acá.
var lineBreaks = regexp.MustCompile("\r\n|[\n\r\v\f\x1c\x1d\x1e\u0085\u2028\u2029]")

// pySpace es `str.isspace` de Python: los espacios de Unicode más los separadores 0x1c–0x1f.
func pySpace(r rune) bool { return unicode.IsSpace(r) || (r >= 0x1c && r <= 0x1f) }

// PageTextHash es la huella del texto de una página: sha256 de lo que imprime `pg confluence read` sin la
// línea del id —el título como `# …`, una línea en blanco y el cuerpo pasado a texto—, sin los espacios al
// final de cada línea ni al principio y al final del todo. Cambia cuando cambia lo que se lee, no cuando
// Confluence sube la versión por un retoque de formato que el texto no muestra.
func PageTextHash(title, storage string) string {
	text := "# " + title + "\n\n" + StorageToText(storage) + "\n"
	lines := lineBreaks.Split(text, -1)
	if n := len(lines); n > 0 && lines[n-1] == "" {
		lines = lines[:n-1] // splitlines no deja la línea vacía después del último corte
	}
	for i, l := range lines {
		lines[i] = strings.TrimRightFunc(l, pySpace)
	}
	sum := sha256.Sum256([]byte(strings.TrimFunc(strings.Join(lines, "\n"), pySpace)))
	return hex.EncodeToString(sum[:])
}

// PageURL es el enlace estable de una página: por id, no por título, que cambia.
func (c *Client) PageURL(id string) string {
	return strings.TrimRight(c.baseURL, "/") + "/wiki/pages/viewpage.action?pageId=" + url.QueryEscape(id)
}

// PageMeta trae el espacio y el autor de la última versión de una página, que la API v2 no da junto al cuerpo.
func (c *Client) PageMeta(ctx context.Context, id string) (ModifiedPage, error) {
	var out struct {
		Title string `json:"title"`
		Space struct {
			Key string `json:"key"`
		} `json:"space"`
		Version struct {
			Number int    `json:"number"`
			When   string `json:"when"`
			By     struct {
				DisplayName string `json:"displayName"`
			} `json:"by"`
		} `json:"version"`
	}
	if err := c.wiki(ctx, "/wiki/rest/api/content/"+url.PathEscape(id), url.Values{"expand": {"version,space"}}, &out); err != nil {
		return ModifiedPage{}, err
	}
	return ModifiedPage{ID: id, Title: out.Title, Space: out.Space.Key, Author: out.Version.By.DisplayName,
		Version: out.Version.Number, ModifiedAt: out.Version.When}, nil
}
