package slack

import (
	"context"
	"fmt"
	"net/url"
	"strconv"
	"strings"
)

// Me es quién es el dueño del token (auth.test con el token de USUARIO): su id (U…) es lo que se busca para encontrar
// sus menciones (`<@U…>`).
type Me struct {
	UserID string `json:"user_id"`
	User   string `json:"user"`
	Team   string `json:"team"`
	URL    string `json:"url"` // https://<espacio>.slack.com/
}

type meResp struct {
	OK     bool   `json:"ok"`
	Error  string `json:"error"`
	UserID string `json:"user_id"`
	User   string `json:"user"`
	Team   string `json:"team"`
	URL    string `json:"url"`
}

// WhoAmI es auth.test con el id de usuario.
func (c *Client) WhoAmI(ctx context.Context) (*Me, error) {
	var out meResp
	if err := c.post(ctx, "auth.test", map[string]any{}, &out); err != nil {
		return nil, err
	}
	if !out.OK {
		return nil, fmt.Errorf("slack auth.test: %s", out.Error)
	}
	return &Me{UserID: out.UserID, User: out.User, Team: out.Team, URL: out.URL}, nil
}

// SearchMatch es un mensaje que encontró search.messages.
type SearchMatch struct {
	TS        string `json:"ts"`
	Text      string `json:"text"`
	User      string `json:"user"`     // id del autor (U…); vacío si lo mandó un bot
	Username  string `json:"username"` // el handle del autor, o el nombre del bot
	Permalink string `json:"permalink"`
	Channel   struct {
		ID        string `json:"id"`
		Name      string `json:"name"` // en un directo, el id del otro
		IsChannel bool   `json:"is_channel"`
		IsGroup   bool   `json:"is_group"`
		IsIM      bool   `json:"is_im"`
		IsMPIM    bool   `json:"is_mpim"`
		IsPrivate bool   `json:"is_private"`
	} `json:"channel"`
}

type searchResp struct {
	OK       bool   `json:"ok"`
	Error    string `json:"error"`
	Needed   string `json:"needed"`
	Messages struct {
		Matches []SearchMatch `json:"matches"`
	} `json:"messages"`
}

// ScopeError: el token no tiene el permiso que pide el método (Slack contesta `missing_scope` y cuál falta).
type ScopeError struct{ Needed string }

func (e *ScopeError) Error() string {
	return fmt.Sprintf("al token de Slack le falta el permiso %s", e.Needed)
}

// SearchMessages busca mensajes como los buscaría la persona en Slack (search.messages), los más nuevos primero.
// Sólo con el token de USUARIO: scope search:read. `count` va de 1 a 100.
func (c *Client) SearchMessages(ctx context.Context, query string, count int) ([]SearchMatch, error) {
	if count < 1 || count > 100 {
		count = 50
	}
	params := url.Values{"query": {query}, "sort": {"timestamp"}, "sort_dir": {"desc"}, "count": {strconv.Itoa(count)}}
	var out searchResp
	if err := c.get(ctx, "search.messages", params, &out); err != nil {
		return nil, err
	}
	if !out.OK {
		if out.Error == "missing_scope" {
			return nil, &ScopeError{Needed: strings.TrimSpace(out.Needed)}
		}
		return nil, fmt.Errorf("slack search.messages: %s", out.Error)
	}
	return out.Messages.Matches, nil
}

// Profile es lo que hace falta para mostrar a una persona: su nombre y su foto.
type Profile struct {
	ID          string
	Name        string // el que se ve en Slack (display_name, o el nombre real)
	Image       string // 72 px
	IsBot       bool
	Deleted     bool
	RealName    string
	DisplayName string
}

type userInfoResp struct {
	OK    bool   `json:"ok"`
	Error string `json:"error"`
	User  struct {
		ID      string `json:"id"`
		Name    string `json:"name"`
		IsBot   bool   `json:"is_bot"`
		Deleted bool   `json:"deleted"`
		Profile struct {
			RealName    string `json:"real_name"`
			DisplayName string `json:"display_name"`
			Image72     string `json:"image_72"`
		} `json:"profile"`
	} `json:"user"`
}

// UserProfile es users.info. Scope: users:read.
func (c *Client) UserProfile(ctx context.Context, id string) (*Profile, error) {
	var out userInfoResp
	if err := c.get(ctx, "users.info", url.Values{"user": {id}}, &out); err != nil {
		return nil, err
	}
	if !out.OK {
		return nil, fmt.Errorf("slack users.info %s: %s", id, out.Error)
	}
	u := out.User
	name := u.Profile.DisplayName
	if name == "" {
		name = u.Profile.RealName
	}
	if name == "" {
		name = u.Name
	}
	return &Profile{ID: u.ID, Name: name, Image: u.Profile.Image72, IsBot: u.IsBot, Deleted: u.Deleted,
		RealName: u.Profile.RealName, DisplayName: u.Profile.DisplayName}, nil
}
