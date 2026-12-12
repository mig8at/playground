package vault

import (
	"reflect"
	"testing"
)

// diff: por nombre y por huella, con un llavero de prueba (nunca el de verdad).
func TestDiffAndFind(t *testing.T) {
	p := paths(t)
	if _, err := p.ImportEnv("Ambiente · qa", [][2]string{{"A", "1"}, {"B", "2"}, {"C", "3"}, {"token_x", "4"}}, nil, nil); err != nil {
		t.Fatal(err)
	}
	// otro ambiente con algunos nombres iguales: sin --ring, los nombres del archivo van al que más se le parece
	if _, err := p.ImportEnv("Ambiente · dev", [][2]string{{"A", "otro"}, {"B", "otro"}, {"Z", "9"}}, nil, nil); err != nil {
		t.Fatal(err)
	}
	file := [][2]string{{"A", "1"}, {"B", "cambió"}, {"D", "nueva"}, {"token_x", "4"}}
	d, err := p.Diff("ambiente-qa", file)
	if err != nil {
		t.Fatal(err)
	}
	want := RingDiff{Ring: "Ambiente · qa", MissingInVault: []string{"D"}, MissingInFile: []string{"C"}, Different: []string{"B"}, Same: 2,
		Renamed: []Renamed{{From: "token_x", To: "TOKEN_X"}}}
	if !reflect.DeepEqual(d, want) {
		t.Errorf("diff:\n got %+v\nwant %+v", d, want)
	}
	all, nowhere, err := p.DiffAll(file)
	if err != nil {
		t.Fatal(err)
	}
	wantAll := RingDiff{Ring: "Ambiente · qa", MissingInVault: []string{}, MissingInFile: []string{"C"}, Different: []string{"B"}, Same: 2,
		Renamed: []Renamed{{From: "token_x", To: "TOKEN_X"}}}
	if len(all) != 1 || !reflect.DeepEqual(all[0], wantAll) || !reflect.DeepEqual(nowhere, []string{"D"}) {
		t.Errorf("sin --ring: %+v · en ningún llavero %v", all, nowhere)
	}
	found, err := p.Find("token-x")
	if err != nil || len(found) != 1 || found[0].Key != "TOKEN_X" || found[0].Slug != "ambiente-qa" {
		t.Errorf("find: %+v %v", found, err)
	}
	if found, _ := p.Find("nada"); len(found) != 0 {
		t.Errorf("find de algo que no está: %+v", found)
	}
}

// import-env avisa los nombres que guarda distinto.
func TestImportEnvReportsRenamed(t *testing.T) {
	p := paths(t)
	res, err := p.ImportEnv("r", [][2]string{{"ECOMMERCE_TOKEN_8ffe96e2", "x"}, {"OK", "y"}}, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(res.Renamed, []Renamed{{From: "ECOMMERCE_TOKEN_8ffe96e2", To: "ECOMMERCE_TOKEN_8FFE96E2"}}) {
		t.Errorf("renamed: %+v", res.Renamed)
	}
}
