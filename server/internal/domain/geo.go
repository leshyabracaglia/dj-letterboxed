package domain

import "math"

const earthRadiusM = 6371000

// DistanceM is the great-circle (haversine) distance between two points, in
// meters.
func DistanceM(lat1, lng1, lat2, lng2 float64) float64 {
	rad := math.Pi / 180
	dLat := (lat2 - lat1) * rad
	dLng := (lng2 - lng1) * rad
	a := math.Sin(dLat/2)*math.Sin(dLat/2) +
		math.Cos(lat1*rad)*math.Cos(lat2*rad)*math.Sin(dLng/2)*math.Sin(dLng/2)
	return 2 * earthRadiusM * math.Asin(math.Min(1, math.Sqrt(a)))
}

const (
	// CheckInRadiusM is how far around the caller the check-in prompt lists
	// venues, and so how far from a venue's point a check-in at it can be.
	// It doesn't shrink for a precise fix: a venue's coordinates are one
	// point on a building, a club can be a big one, and GPS indoors drifts,
	// so someone inside can read as a few hundred meters off.
	CheckInRadiusM = 400
	// CheckInSlackM is how much further than that a check-in still passes:
	// a venue the prompt listed has to be one they can check in at, even if
	// they walked a little between the list and the tap.
	CheckInSlackM = 100
	// CheckInMaxAccuracyM is the vaguest fix a check-in takes at all.
	CheckInMaxAccuracyM = 1000
)
