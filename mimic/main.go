// mimic — trabajar con las páginas de Mimic desde la consola: recortar y subir imágenes, dictar la tienda de un
// comercio o la página de una entidad desde un JSON (con las imágenes como archivos o URLs, que recorta y sube solo),
// ver lo dictado y su URL, borrarlo y ver el ejemplo de la especificación. La guía: mimic/CLAUDE.md.
package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

const usage = `mimic — las páginas de Mimic desde la consola (la guía: mimic/CLAUDE.md)

  mimic image logo|product <archivo|url> [salida] [--fit cover|contain] [--upload]
      la lleva al tamaño de su campo: logo 256×256 (PNG, entero), product 800×800 (llena el cuadrado; JPG, o PNG
      si tiene transparencia). Sin salida, la escribe al lado con -logo.png / -product.jpg (o .png); con --upload además la sube y escribe su ruta.
  mimic upload <archivo>                 sube una imagen que ya tiene su tamaño
  mimic page store <hash> <body.json>    dicta la tienda de una sucursal
  mimic page lender <id> <body.json>     dicta la página de una entidad en Redirección
      En el JSON, «logo» y las fotos de cada producto («image», «images» y las «images» de cada color) pueden ser
      un archivo (relativo al JSON) o una URL: se recortan, se suben y se dictan con su ruta. Un producto con
      «model» (un sku del catálogo o un .sculta) se fotografía solo: tres ángulos por color (o «angles»), y
      «model» y «angles» no van a Mimic. --ttl 1d|7d|30d: cuánto vive (sin él, una semana; 30 días como mucho).
  mimic extend store <hash> | extend lender <id> [--ttl 30d]
      alarga lo dictado: vence a --ttl desde ahora (30 días si no se dice, y ése es el tope). Todo vence: lo vencido
      se vuelve a dictar.
  mimic status store <hash> | status lender <id>
      cómo está, en una línea: cuánto le queda y cuántos productos, colores, fotos y opiniones tiene, y su URL.
      Cambiar algo (un producto, el nombre, una foto) es volver a dictar el JSON entero con «page».
  mimic show store <hash> | show lender <id>   lo dictado (el token, tapado) y la URL de la página
  mimic url store <hash> [--v2] | url lender <id> --branch <hash>
  mimic rm store <hash> | rm lender <id>       borra lo dictado: vuelve al default
  mimic example store|lender                   el ejemplo de la especificación, listo para copiar, y sus campos

  mimic model <archivo.sculta|sku> [salida.png] [--color #hex] [--angle three-quarter|front|side|back] [--upload]
      la foto de un producto modelado con Sculta: 800×800, con la cámara del catálogo encuadrada sola, en PNG
      sin fondo y con una sombra suave (la tienda la pone sobre la base de su tema).
      Un sku sin .sculta es uno del catálogo (mimic/catalog/<sku>.sculta). --color pinta las piezas que el
      modelo nombra en su línea «# paint:».
  mimic catalog [--out carpeta] [--upload]     las fotos de todo el catálogo (con --upload, sus rutas)

  --mimic <url>   a qué Mimic (o MIMIC_URL; por defecto https://mimic.creditop.com, con la VPN;
                  http://localhost:8114 el de la Mac)
  --space <s>     el ambiente de la URL de la página: qa (por defecto), local, dev, staging
  --json          la salida en JSON (image, upload, page, show, url, extend)
`

type opts struct {
	args   []string
	mimic  string
	space  string
	fit    string
	ttl    string
	branch string
	out    string
	color  string
	angle  string
	upload bool
	v2     bool
	json   bool
}

func parse(argv []string) (opts, error) {
	o := opts{mimic: os.Getenv("MIMIC_URL"), space: "qa"}
	if o.mimic == "" {
		o.mimic = "https://mimic.creditop.com"
	}
	str := map[string]*string{"--mimic": &o.mimic, "--space": &o.space, "--fit": &o.fit, "--ttl": &o.ttl, "--branch": &o.branch, "--out": &o.out,
		"--color": &o.color, "--angle": &o.angle}
	boolean := map[string]*bool{"--upload": &o.upload, "--v2": &o.v2, "--json": &o.json}
	for i := 0; i < len(argv); i++ {
		a := argv[i]
		if !strings.HasPrefix(a, "--") {
			o.args = append(o.args, a)
			continue
		}
		name, value, hasValue := strings.Cut(a, "=")
		if p, ok := boolean[name]; ok {
			*p = true
			continue
		}
		p, ok := str[name]
		if !ok {
			return o, fmt.Errorf("no conozco «%s»", name)
		}
		if !hasValue {
			if i+1 >= len(argv) {
				return o, fmt.Errorf("«%s» lleva un valor", name)
			}
			i++
			value = argv[i]
		}
		*p = value
	}
	return o, nil
}

func main() {
	if len(os.Args) < 2 || os.Args[1] == "help" || os.Args[1] == "-h" || os.Args[1] == "--help" {
		fmt.Print(usage)
		return
	}
	o, err := parse(os.Args[2:])
	if err == nil {
		err = run(os.Args[1], o)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "mimic:", err)
		var u usageError
		if errors.As(err, &u) {
			os.Exit(2)
		}
		os.Exit(1)
	}
}

type usageError struct{ msg string }

func (e usageError) Error() string { return e.msg + " (mimic help)" }

func run(cmd string, o opts) error {
	c := newClient(o.mimic)
	switch cmd {
	case "image":
		return cmdImage(c, o)
	case "upload":
		return cmdUpload(c, o)
	case "page":
		return cmdPage(c, o)
	case "show":
		return cmdShow(c, o)
	case "status":
		return cmdStatus(c, o)
	case "url":
		p, anchor, err := pageArg(o)
		if err != nil {
			return err
		}
		u, err := pageURL(o, p, anchor)
		if err != nil {
			return err
		}
		return emit(o, map[string]string{"url": u}, u)
	case "rm":
		p, anchor, err := pageArg(o)
		if err != nil {
			return err
		}
		if err := c.remove(p, anchor); err != nil {
			return err
		}
		fmt.Printf("borrado: %s %s vuelve al default\n", p.Name, anchor)
		return nil
	case "extend":
		p, anchor, err := pageArg(o)
		if err != nil {
			return err
		}
		ttl := o.ttl
		if ttl == "" {
			ttl = "30d"
		}
		e, err := c.extend(p, anchor, ttl)
		if err != nil {
			return err
		}
		msg := fmt.Sprintf("alargado: %s %s vence %s", p.Name, anchor, e.ExpiresAt)
		if e.Capped {
			msg += " (se recortó al tope de 30 días)"
		}
		return emit(o, map[string]any{"page": p.Name, "anchor": anchor, "expires_at": e.ExpiresAt, "capped": e.Capped}, msg)
	case "example":
		return cmdExample(c, o)
	case "model":
		return cmdModel(c, o)
	case "catalog":
		return cmdCatalog(c, o)
	}
	return usageError{fmt.Sprintf("no conozco el comando «%s»", cmd)}
}

// emit escribe en JSON con --json, o el texto.
func emit(o opts, v any, text string) error {
	if o.json {
		enc := json.NewEncoder(os.Stdout)
		enc.SetIndent("", "  ")
		enc.SetEscapeHTML(false)
		return enc.Encode(v)
	}
	fmt.Println(text)
	return nil
}

func cmdImage(c *client, o opts) error {
	if len(o.args) < 2 || len(o.args) > 3 {
		return usageError{"image lleva el tipo (logo o product) y la imagen"}
	}
	kind, src := o.args[0], o.args[1]
	data, err := readSource(src)
	if err != nil {
		return err
	}
	p, err := prepare(kind, data, o.fit)
	if err != nil {
		return err
	}
	out := ""
	if len(o.args) == 3 {
		out = o.args[2]
	} else {
		out = defaultOut(src, kind, p.Format)
	}
	if err := os.WriteFile(out, p.Data, 0o644); err != nil {
		return err
	}
	if w := p.warning(); w != "" {
		fmt.Fprintln(os.Stderr, "mimic: ⚠", w)
	}
	fmt.Fprintf(os.Stderr, "%s (%d×%d, %s, %d bytes)\n", out, p.Width, p.Height, p.Fit, len(p.Data))
	res := map[string]any{"file": out, "kind": kind, "width": p.Width, "height": p.Height, "bytes": len(p.Data), "fit": p.Fit}
	if !o.upload {
		return emit(o, res, out)
	}
	u, err := c.upload(p.Data, p.Format)
	if err != nil {
		return err
	}
	res["path"] = u.Path
	return emit(o, res, u.Path)
}

// defaultOut: al lado de la original (en la carpeta actual si es una URL), con el tipo en el nombre.
func defaultOut(src, kind, format string) string {
	name := src
	if u, err := url.Parse(src); err == nil && (u.Scheme == "http" || u.Scheme == "https") {
		name = filepath.Base(u.Path)
		if name == "" || name == "/" || name == "." {
			name = "imagen"
		}
	}
	return strings.TrimSuffix(name, filepath.Ext(name)) + "-" + kind + "." + format
}

func cmdUpload(c *client, o opts) error {
	if len(o.args) != 1 {
		return usageError{"upload lleva el archivo"}
	}
	data, err := os.ReadFile(o.args[0])
	if err != nil {
		return err
	}
	format := "png"
	if len(data) > 2 && data[0] == 0xFF && data[1] == 0xD8 {
		format = "jpg"
	}
	u, err := c.upload(data, format)
	if err != nil {
		var ae *apiError
		if errors.As(err, &ae) && ae.Status == 422 {
			return fmt.Errorf("%w — recortala con: mimic image logo|product %s --upload", err, o.args[0])
		}
		return err
	}
	return emit(o, u, u.Path)
}

// pageArg lee «store <hash>» o «lender <id>».
func pageArg(o opts) (page, string, error) {
	if len(o.args) < 2 {
		return page{}, "", usageError{"falta la página (store o lender) y su ancla"}
	}
	p, ok := pages[o.args[0]]
	if !ok {
		return page{}, "", usageError{fmt.Sprintf("la página es «store» o «lender», no «%s»", o.args[0])}
	}
	anchor := strings.TrimSpace(o.args[1])
	if anchor == "" {
		return page{}, "", usageError{"falta " + p.What}
	}
	return p, anchor, nil
}

// pageURL: dónde se abre la página en el ambiente pedido.
func pageURL(o opts, p page, anchor string) (string, error) {
	base := strings.TrimRight(o.mimic, "/") + "/" + o.space
	if p.Name == "store" {
		prov := "ecommerce"
		if o.v2 {
			prov = "ecommerce-v2"
		}
		return fmt.Sprintf("%s/%s/%s", base, prov, url.PathEscape(anchor)), nil
	}
	if o.branch == "" {
		return "", errors.New("la página de una entidad se abre para una sucursal: --branch <hash> (la de la solicitud que va a decidir)")
	}
	q := url.Values{"branch": {o.branch}, "lender": {anchor}}
	return fmt.Sprintf("%s/redirect-lender/entidad?%s", base, q.Encode()), nil
}

func cmdPage(c *client, o opts) error {
	if len(o.args) != 3 {
		return usageError{"page lleva la página (store o lender), su ancla y el JSON del cuerpo"}
	}
	p, anchor, err := pageArg(o)
	if err != nil {
		return err
	}
	file := o.args[2]
	raw, err := os.ReadFile(file)
	if err != nil {
		return err
	}
	var body map[string]any
	if err := json.Unmarshal(raw, &body); err != nil {
		return fmt.Errorf("%s no es un objeto JSON: %w", file, err)
	}
	// Si alguien pasó el sobre entero ({request, response}), se toma el cuerpo.
	if res, ok := body["response"].(map[string]any); ok {
		if b, ok := res["body"].(map[string]any); ok {
			body = b
		}
	}
	if p.Name == "store" {
		if err := keepTokens(c, p, anchor, body); err != nil {
			return err
		}
	}
	images, err := resolveImages(c, body, filepath.Dir(file), o.fit)
	if err != nil {
		return err
	}
	if err := c.dictate(p, anchor, body, o.ttl); err != nil {
		var ae *apiError
		if errors.As(err, &ae) && ae.Status == 400 {
			return fmt.Errorf("%w\n  los campos: mimic example %s", err, p.Name)
		}
		return err
	}
	res := map[string]any{"page": p.Name, "anchor": anchor, "images": images}
	text := fmt.Sprintf("dictada: %s %s", p.Name, anchor)
	if u, err := pageURL(o, p, anchor); err == nil {
		res["url"] = u
		text += "\n" + u
	} else {
		text += "\n(la URL: mimic url lender " + anchor + " --branch <hash>)"
	}
	return emit(o, res, text)
}

// keepTokens: una tienda lleva el token de la v1 («token») o el de la v2 («link_token»), y Mimic no deja dictarla sin
// ninguno. El JSON de una tienda se guarda sin ellos (son credenciales de la sucursal), así que si no los trae se
// conservan los que ya tiene lo dictado. Sin ninguno, se frena antes de fotografiar y subir las imágenes.
func keepTokens(c *client, p page, anchor string, body map[string]any) error {
	has := func(k string) bool { v, _ := body[k].(string); return v != "" }
	if has("token") || has("link_token") {
		return nil
	}
	current, _, err := c.dictated(p, anchor)
	if err != nil {
		return err
	}
	for _, k := range []string{"token", "link_token"} {
		if v, _ := current[k].(string); v != "" {
			body[k] = v
		}
	}
	if has("token") || has("link_token") {
		return nil
	}
	return fmt.Errorf("la tienda %s no tiene token: va «token» (la credencial de ecommerce de la sucursal, para la v1) o "+
		"«link_token» (el token de ecommerce, para la v2) en el JSON. Una vez dictado, se conserva al volver a dictarla", anchor)
}

// resolveImages recorre «logo» y la «image» de cada producto: lo que no es ya una ruta de Mimic ni un data URL es un
// archivo (relativo al JSON) o una URL, y se recorta a su tamaño y se sube. Devuelve qué se subió, por campo.
func resolveImages(c *client, body map[string]any, dir, fit string) (map[string]string, error) {
	done := map[string]string{}
	fix := func(field, kind string, holder map[string]any, key string) error {
		v, _ := holder[key].(string)
		v = strings.TrimSpace(v)
		if v == "" || strings.HasPrefix(v, "/api/images/") || strings.HasPrefix(v, "data:") {
			return nil
		}
		src := v
		if !strings.HasPrefix(v, "http://") && !strings.HasPrefix(v, "https://") && !filepath.IsAbs(v) {
			src = filepath.Join(dir, v)
		}
		data, err := readSource(src)
		if err != nil {
			return fmt.Errorf("%s (%s): %w", field, v, err)
		}
		f := fit
		if f == "" {
			f = kinds[kind].Fit
		}
		p, err := prepare(kind, data, f)
		if err != nil {
			return fmt.Errorf("%s (%s): %w", field, v, err)
		}
		if w := p.warning(); w != "" {
			fmt.Fprintf(os.Stderr, "mimic: ⚠ %s: %s\n", field, w)
		}
		u, err := c.upload(p.Data, p.Format)
		if err != nil {
			return fmt.Errorf("%s: %w", field, err)
		}
		holder[key] = u.Path
		done[field] = u.Path
		fmt.Fprintf(os.Stderr, "%s ← %s (%d×%d)\n", field, v, p.Width, p.Height)
		return nil
	}
	if err := fix("logo", "logo", body, "logo"); err != nil {
		return nil, err
	}
	fixList := func(field string, holder map[string]any, key string) error {
		list, _ := holder[key].([]any)
		for j := range list {
			tmp := map[string]any{"v": list[j]}
			if err := fix(fmt.Sprintf("%s.%d", field, j), "product", tmp, "v"); err != nil {
				return err
			}
			list[j] = tmp["v"]
		}
		return nil
	}
	if products, ok := body["products"].([]any); ok {
		for i, item := range products {
			prod, ok := item.(map[string]any)
			if !ok {
				continue
			}
			field := fmt.Sprintf("products.%d", i)
			if err := modelImages(c, prod, field, dir, done); err != nil {
				return nil, err
			}
			if err := fix(field+".image", "product", prod, "image"); err != nil {
				return nil, err
			}
			if err := fixList(field+".images", prod, "images"); err != nil {
				return nil, err
			}
			colors, _ := prod["colors"].([]any)
			for j, ci := range colors {
				if col, ok := ci.(map[string]any); ok {
					if err := fixList(fmt.Sprintf("%s.colors.%d.images", field, j), col, "images"); err != nil {
						return nil, err
					}
				}
			}
		}
	}
	return done, nil
}

// modelImages fotografía un producto con «model» (un sku del catálogo o un .sculta, relativo al JSON): con colores,
// cada color que no trae fotos recibe una por ángulo, pintada de su «hex»; sin colores, «images» recibe una por
// ángulo si no trae. Los ángulos son los de «angles» o los de siempre. «model» y «angles» no son campos de Mimic: se
// sacan del cuerpo.
func modelImages(c *client, prod map[string]any, field, dir string, done map[string]string) error {
	name, _ := prod["model"].(string)
	angles := defaultAngles
	if list, ok := prod["angles"].([]any); ok && len(list) > 0 {
		angles = nil
		for _, a := range list {
			if s, ok := a.(string); ok {
				angles = append(angles, s)
			}
		}
	}
	delete(prod, "model")
	delete(prod, "angles")
	if strings.TrimSpace(name) == "" {
		return nil
	}
	model := name
	if strings.HasSuffix(model, ".sculta") {
		if !filepath.IsAbs(model) {
			model = filepath.Join(dir, model)
		}
	} else {
		model = filepath.Join(catalogDir(), model+".sculta")
	}
	if _, err := os.Stat(model); err != nil {
		return fmt.Errorf("%s.model: no está %s (los del catálogo: mimic catalog)", field, model)
	}
	shoot := func(f, paint string) ([]any, error) {
		var out []any
		for _, a := range angles {
			png, err := renderModel(model, kinds["product"].Size, look{Angle: a, Paint: paint})
			if err != nil {
				return nil, fmt.Errorf("%s: %w", f, err)
			}
			p, err := prepare("product", png, "cover")
			if err != nil {
				return nil, fmt.Errorf("%s: %w", f, err)
			}
			u, err := c.upload(p.Data, p.Format)
			if err != nil {
				return nil, fmt.Errorf("%s: %w", f, err)
			}
			out = append(out, u.Path)
			done[fmt.Sprintf("%s.%d", f, len(out)-1)] = u.Path
		}
		fmt.Fprintf(os.Stderr, "%s ← %s (%d fotos%s)\n", f, filepath.Base(model), len(out), map[bool]string{true: ", " + paint, false: ""}[paint != ""])
		return out, nil
	}
	colors, _ := prod["colors"].([]any)
	if len(colors) > 0 {
		for j, ci := range colors {
			col, ok := ci.(map[string]any)
			if !ok {
				continue
			}
			if imgs, _ := col["images"].([]any); len(imgs) > 0 {
				continue
			}
			hex, _ := col["hex"].(string)
			shots, err := shoot(fmt.Sprintf("%s.colors.%d.images", field, j), hex)
			if err != nil {
				return err
			}
			col["images"] = shots
		}
		return nil
	}
	if imgs, _ := prod["images"].([]any); len(imgs) > 0 {
		return nil
	}
	shots, err := shoot(field+".images", "")
	if err != nil {
		return err
	}
	prod["images"] = shots
	return nil
}

func cmdShow(c *client, o opts) error {
	p, anchor, err := pageArg(o)
	if err != nil {
		return err
	}
	body, until, err := c.dictated(p, anchor)
	if err != nil {
		return err
	}
	u, urlErr := pageURL(o, p, anchor)
	if o.json {
		res := map[string]any{"page": p.Name, "anchor": anchor, "dictated": body != nil, "body": body}
		if until != "" {
			res["until"] = until
		}
		if urlErr == nil {
			res["url"] = u
		}
		return emit(o, res, "")
	}
	if body == nil {
		fmt.Printf("%s %s: sin dictado, sale el default\n", p.Name, anchor)
	} else {
		if t, ok := body["token"].(string); ok && t != "" {
			body["token"] = "•••" // la credencial de la sucursal no se muestra
		}
		pretty, _ := json.MarshalIndent(body, "", "  ")
		fmt.Printf("%s %s: dictada, %s\n%s\n", p.Name, anchor, until, pretty)
	}
	if urlErr == nil {
		fmt.Println(u)
	}
	return nil
}

// cmdStatus: `mimic status store <hash>` dice cómo está lo dictado, con el GET de la ruta (no trae lo dictado).
func cmdStatus(c *client, o opts) error {
	p, anchor, err := pageArg(o)
	if err != nil {
		return err
	}
	st, err := c.status(p, anchor)
	if err != nil {
		return err
	}
	u, urlErr := pageURL(o, p, anchor)
	if o.json {
		if urlErr == nil {
			st["url"] = u
		}
		return emit(o, st, "")
	}
	if st["dictated"] != true {
		fmt.Printf("%s %s: sin dictado, sale el default\n", p.Name, anchor)
	} else {
		sum, _ := st["summary"].(map[string]any)
		line := fmt.Sprintf("%s %s", p.Name, anchor)
		if n, _ := sum["name"].(string); n != "" {
			line += " · " + n
		}
		line += fmt.Sprintf(" · le quedan %v (se alarga hasta %v)", st["remaining"], st["max_ttl"])
		var parts []string
		for _, k := range []struct{ key, one, many string }{
			{"products", "producto", "productos"}, {"colors", "color", "colores"},
			{"images", "foto", "fotos"}, {"reviews", "opinión", "opiniones"},
		} {
			if n, ok := sum[k.key].(float64); ok {
				word := k.many
				if n == 1 {
					word = k.one
				}
				parts = append(parts, fmt.Sprintf("%d %s", int(n), word))
			}
		}
		if len(parts) > 0 {
			line += " · " + strings.Join(parts, ", ")
		}
		fmt.Println(line)
	}
	if urlErr == nil {
		fmt.Println(u)
	}
	return nil
}

func cmdExample(c *client, o opts) error {
	if len(o.args) != 1 {
		return usageError{"example lleva la página: store o lender"}
	}
	p, ok := pages[o.args[0]]
	if !ok {
		return usageError{fmt.Sprintf("la página es «store» o «lender», no «%s»", o.args[0])}
	}
	example, fields, err := c.spec(p)
	if err != nil {
		return err
	}
	pretty, _ := json.MarshalIndent(example, "", "  ")
	fmt.Printf("# el cuerpo de ejemplo (guardalo como body.json y dictalo con: mimic page %s <%s> body.json)\n%s\n\n# los campos\n",
		p.Name, p.Anchor, pretty)
	printFields(fields, "")
	return nil
}

// printFields lista los campos de un esquema, con su tipo y descripción, uno por línea y con su camino.
func printFields(s map[string]any, path string) {
	props, _ := s["properties"].(map[string]any)
	required := map[string]bool{}
	if r, ok := s["required"].([]any); ok {
		for _, k := range r {
			if name, ok := k.(string); ok {
				required[name] = true
			}
		}
	}
	names := make([]string, 0, len(props))
	for k := range props {
		names = append(names, k)
	}
	sort.Strings(names)
	// Dos hermanos con los mismos campos (theme.light y theme.dark) se listan una vez.
	seen := map[string]string{}
	for _, k := range names {
		sub, _ := props[k].(map[string]any)
		full := k
		if path != "" {
			full = path + "." + k
		}
		typ, _ := sub["type"].(string)
		desc, _ := sub["description"].(string)
		mark := ""
		if required[k] {
			mark = " (obligatorio)"
		}
		if img, _ := sub["x-image"].(string); img != "" {
			typ = "imagen " + img
		}
		fmt.Printf("  %-36s %-14s %s\n", full, typ, strings.TrimSpace(desc+mark))
		if sig := fieldNames(sub); sig != "" {
			if first, ok := seen[sig]; ok {
				fmt.Printf("  %-36s %-14s los mismos campos que %s\n", full+".*", "", first)
				continue
			}
			seen[sig] = full
		}
		switch typ {
		case "object":
			printFields(sub, full)
		case "array":
			if items, ok := sub["items"].(map[string]any); ok {
				printFields(items, full+"[]")
			}
		}
	}
}

// fieldNames: los nombres de los campos de un objeto, para reconocer dos iguales (vacío si no tiene).
func fieldNames(s map[string]any) string {
	props, _ := s["properties"].(map[string]any)
	if len(props) == 0 {
		return ""
	}
	names := make([]string, 0, len(props))
	for k := range props {
		names = append(names, k)
	}
	sort.Strings(names)
	return strings.Join(names, ",")
}
