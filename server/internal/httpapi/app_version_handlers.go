package httpapi

import "net/http"

// minIOSBuild is the oldest iOS build number (CFBundleVersion, EAS's
// auto-incremented buildNumber) still allowed to use the app. Anything older
// gets a blocking "update required" screen. To force an update: once the new
// build is released on the App Store (approved isn't enough: App Store users
// would be told to update with nothing to update to), set this to its build
// number and push - the server deploy picks it up. 0 disables the check.
// 47 is 1.2.2.
const minIOSBuild = 47

// iosUpdateURL opens the app's App Store page (ascAppId from eas.json).
const iosUpdateURL = "itms-apps://apps.apple.com/app/id6812424146"

type AppVersionResponse struct {
	MinIOSBuild  int    `json:"minIosBuild"`
	IOSUpdateURL string `json:"iosUpdateUrl"`
}

// GetAppVersion godoc
//
//	@Summary	Minimum supported native app build, for the client's force-update check
//	@Tags		app
//	@Produce	json
//	@Success	200	{object}	AppVersionResponse
//	@Router		/api/app-version [get]
func (h *Handlers) GetAppVersion(w http.ResponseWriter, r *http.Request) {
	WriteJSON(w, http.StatusOK, AppVersionResponse{
		MinIOSBuild:  minIOSBuild,
		IOSUpdateURL: iosUpdateURL,
	})
}
