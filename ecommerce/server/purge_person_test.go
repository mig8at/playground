package main

import (
	"strings"
	"testing"
)

func TestClassifyKey(t *testing.T) {
	cases := []struct{ in, kind, norm string }{
		{"3000000077", "phone", "3000000077"},
		{"+57 300 000 0077", "phone", "3000000077"},
		{"573000000077", "phone", "3000000077"},
		{"1000000077", "document", "1000000077"},
		{"79799966", "document", "79799966"},
		{"Jose.Guzman+0077@Creditop.com", "email", "jose.guzman+0077@creditop.com"},
	}
	for _, c := range cases {
		kind, norm, err := classifyKey(c.in)
		if err != nil || kind != c.kind || norm != c.norm {
			t.Errorf("classifyKey(%q) = %q %q %v; quería %q %q", c.in, kind, norm, err, c.kind, c.norm)
		}
	}
	for _, bad := range []string{"", "TEMP-452-3023398617", "123", "a@b", "100' OR 1=1"} {
		if _, _, err := classifyKey(bad); err == nil {
			t.Errorf("classifyKey(%q) debía fallar", bad)
		}
	}
}

func TestBaseDocument(t *testing.T) {
	cases := map[string]string{
		"1000000077":                 "1000000077",
		"935357107-t13":              "935357107",
		"TEMP-452-+573023398617":     "",
		"2-1050957574":               "",
		"TEMP-3605-+573150645046-t1": "",
	}
	for in, want := range cases {
		if got := baseDocument(in); got != want {
			t.Errorf("baseDocument(%q) = %q; quería %q", in, got, want)
		}
	}
}

func testSchema() *schemaInfo {
	s := &schemaInfo{cols: map[string]map[string]columnInfo{}, hasID: map[string]bool{}}
	add := func(table string, id bool, cols ...string) {
		s.cols[table] = map[string]columnInfo{}
		if id {
			s.cols[table]["id"] = columnInfo{}
			s.hasID[table] = true
		}
		for _, c := range cols {
			s.cols[table][strings.TrimSuffix(c, "?")] = columnInfo{nullable: strings.HasSuffix(c, "?")}
		}
	}
	add("users", true, "user_profile_id", "corporate_user_id?")
	add("user_requests", true, "user_id", "user_request_status_id")
	add("otps", true, "user_id")
	add("promissory_notes", true, "user_request_id", "otp_id?")
	add("risk_central_user_data", true, "user_id")
	add("creditop_x_revolving_credit_calculation_logs", true, "experian_risk_central_user_data_id?")
	add("creditop_x_requests_history", true, "user_id")
	add("creditop_x_payments", true, "request_history_id")
	add("cosigners", true, "user_request_id", "cosigner_user_id?")
	add("corporate_users", true)
	add("user_request_statuses", true)
	add("user_profiles", true)
	return s
}

func TestParentOf(t *testing.T) {
	s := testSchema()
	cases := map[string]string{
		"otp_id":                             "otps",
		"experian_risk_central_user_data_id": "risk_central_user_data",
		"request_history_id":                 "creditop_x_requests_history",
		"cosigner_user_id":                   "users",
		"corporate_user_id":                  "corporate_users",
		"user_request_status_id":             "user_request_statuses",
		"user_id":                            "",
		"user_request_id":                    "",
		"exp_request_id":                     "",
	}
	for col, want := range cases {
		if got := s.parentOf(col); got != want {
			t.Errorf("parentOf(%q) = %q; quería %q", col, got, want)
		}
	}
}

func TestCountOrphansReportsWhatStillPoints(t *testing.T) {
	tree := &personTree{
		ids:       map[string]map[int]bool{"otps": {7: true}, "users": {1: true}},
		noID:      map[string][]string{},
		roots:     map[string]string{"otps": "`user_id` IN (1)"},
		relations: []relation{{"promissory_notes", "otp_id", "otps"}},
		nullify:   []relation{{"cosigners", "cosigner_user_id", "users"}},
	}
	queries := []string{}
	got, err := countOrphansWith(func(q string) (int, error) {
		queries = append(queries, q)
		if strings.Contains(q, "`promissory_notes`") {
			return 2, nil
		}
		return 0, nil
	}, tree)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got[0] != "promissory_notes.otp_id: 2" {
		t.Fatalf("huérfanos = %v; quería sólo promissory_notes.otp_id: 2", got)
	}
	joined := strings.Join(queries, "\n")
	for _, want := range []string{"`cosigner_user_id` IN (1)", "FROM `otps` WHERE `id` IN (7)", "FROM `users` WHERE `id` IN (1)", "FROM `otps` WHERE `user_id` IN (1)"} {
		if !strings.Contains(joined, want) {
			t.Errorf("no se revisó %q:\n%s", want, joined)
		}
	}
}

func TestInListNeverEmpty(t *testing.T) {
	if got := inList("user_id", nil); got != "FALSE" {
		t.Errorf("inList vacío = %q; quería FALSE", got)
	}
	if got := inList("user_id", []int{3, 4}); got != "`user_id` IN (3,4)" {
		t.Errorf("inList = %q", got)
	}
}

func TestIsAuditTable(t *testing.T) {
	for name, want := range map[string]bool{
		"users_audit": true, "applications_audit": true, "device_lock_audits": true,
		"audit_scope_users": false, "user_requests": false, "auditors": false,
	} {
		if got := isAuditTable(name); got != want {
			t.Errorf("isAuditTable(%q) = %v, quiero %v", name, got, want)
		}
	}
}
