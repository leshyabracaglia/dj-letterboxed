package domain

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// A venue's pictures from Google: photos people posted of the place, and a
// map of where it is. Both are fetched here so the API key never reaches the
// app, count against the daily budget, and are kept for a while, since a
// venue's page is opened far more often than its photos change.

// PlacePhoto is one of a place's photos on Google: a link to the picture
// itself (on Google's servers, good for some hours) and who took it, which
// Google requires shown with it.
type PlacePhoto struct {
	URL          string             `json:"url"`
	Width        int                `json:"width"`
	Height       int                `json:"height"`
	Attributions []PhotoAttribution `json:"attributions"`
}

type PhotoAttribution struct {
	Name string `json:"name"`
	// URL is their Google Maps profile, when Google gives one.
	URL string `json:"url"`
}

// placePhotosTTL is how long a venue's photos are kept before Google is
// asked again: a day, which Google's terms allow, so only venues people
// open cost anything, at most once a day each. (Its photo links can lapse
// sooner; the app hides any that don't load.)
const placePhotosTTL = 24 * time.Hour

// PlacePhotos is up to max of a place's photos, Google's first (the ones it
// shows first) first. A place with none gives an empty list.
func (c *PlacesClient) PlacePhotos(ctx context.Context, placeID string, max int) ([]PlacePhoto, error) {
	v, err := c.cached(fmt.Sprintf("photos:%s:%d", placeID, max), placePhotosTTL, func() (any, error) {
		return c.placePhotos(ctx, placeID, max)
	})
	if err != nil {
		return nil, err
	}
	return v.([]PlacePhoto), nil
}

func (c *PlacesClient) placePhotos(ctx context.Context, placeID string, max int) ([]PlacePhoto, error) {
	var place struct {
		Photos []struct {
			Name               string `json:"name"`
			WidthPx            int    `json:"widthPx"`
			HeightPx           int    `json:"heightPx"`
			AuthorAttributions []struct {
				DisplayName string `json:"displayName"`
				URI         string `json:"uri"`
			} `json:"authorAttributions"`
		} `json:"photos"`
	}
	if err := c.do(ctx, http.MethodGet, "/places/"+url.PathEscape(placeID), nil, "photos", &place); err != nil {
		return nil, err
	}
	out := []PlacePhoto{}
	for _, p := range place.Photos {
		if len(out) == max {
			break
		}
		// "places/{place}/photos/{photo}": anything else isn't a photo name
		// to put in a path.
		if !strings.HasPrefix(p.Name, "places/") || strings.Contains(p.Name, "..") {
			continue
		}
		var media struct {
			PhotoURI string `json:"photoUri"`
		}
		if err := c.do(ctx, http.MethodGet, "/"+p.Name+"/media?maxWidthPx=1200&skipHttpRedirect=true", nil, "", &media); err != nil {
			return nil, err
		}
		if !strings.HasPrefix(media.PhotoURI, "https://") {
			continue
		}
		photo := PlacePhoto{URL: media.PhotoURI, Width: p.WidthPx, Height: p.HeightPx, Attributions: []PhotoAttribution{}}
		for _, a := range p.AuthorAttributions {
			if a.DisplayName == "" {
				continue
			}
			uri := a.URI
			if strings.HasPrefix(uri, "//") {
				uri = "https:" + uri
			}
			if !strings.HasPrefix(uri, "https://") {
				uri = ""
			}
			photo.Attributions = append(photo.Attributions, PhotoAttribution{Name: a.DisplayName, URL: uri})
		}
		out = append(out, photo)
	}
	return out, nil
}

// The map's look: the app's dark wall, grey streets, no businesses or
// transit icons crowding the pin (which is the app's violet).
var staticMapStyles = []string{
	"element:geometry|color:0x141414",
	"element:labels.text.fill|color:0x8a8a8a",
	"element:labels.text.stroke|color:0x0b0b0b",
	"element:labels.icon|visibility:off",
	"feature:poi|visibility:off",
	"feature:transit|visibility:off",
	"feature:road|element:geometry|color:0x2b2b2b",
	"feature:road.highway|element:geometry|color:0x3a3a3a",
	"feature:water|element:geometry|color:0x050505",
	"feature:administrative|element:geometry|visibility:off",
}

// StaticMap is a PNG map around a point with a pin on it, from the Maps
// Static API, kept for a day.
func (c *PlacesClient) StaticMap(ctx context.Context, lat, lng float64) ([]byte, error) {
	point := fmt.Sprintf("%.5f,%.5f", lat, lng)
	v, err := c.cached("map:"+point, 24*time.Hour, func() (any, error) {
		return c.staticMap(ctx, point)
	})
	if err != nil {
		return nil, err
	}
	return v.([]byte), nil
}

func (c *PlacesClient) staticMap(ctx context.Context, point string) ([]byte, error) {
	if err := c.spend(); err != nil {
		return nil, err
	}
	q := url.Values{}
	q.Set("center", point)
	q.Set("zoom", "15")
	q.Set("size", "640x280")
	q.Set("scale", "2")
	q.Set("format", "png")
	q.Set("markers", "color:0x5B3DF5|"+point)
	for _, s := range staticMapStyles {
		q.Add("style", s)
	}
	q.Set("key", c.apiKey)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://maps.googleapis.com/maps/api/staticmap?"+q.Encode(), nil)
	if err != nil {
		return nil, err
	}
	resp, err := c.http.Do(req)
	if err != nil {
		// The error quotes the URL, which has the API key in it; it gets logged.
		var urlErr *url.Error
		if errors.As(err, &urlErr) {
			err = urlErr.Err
		}
		return nil, fmt.Errorf("google static map request failed: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK || !strings.HasPrefix(resp.Header.Get("Content-Type"), "image/") {
		detail, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return nil, fmt.Errorf("google static map failed: %d: %s", resp.StatusCode, strings.TrimSpace(string(detail)))
	}
	// A map this size is ~100KB; anything far bigger isn't one.
	return io.ReadAll(io.LimitReader(resp.Body, 2<<20))
}
