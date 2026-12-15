variable "project" {
  type = string
}

variable "db_endpoint" {
  type        = string
  description = "address:port"
}

variable "db_name" {
  type = string
}

variable "db_app_username" {
  type        = string
  description = "Least-privilege Postgres role the API connects as."
  default     = "beatboxd_app"
}

variable "db_readonly_username" {
  type        = string
  description = "SELECT-only Postgres role for inspecting prod (scripts/prod-db.sh)."
  default     = "beatboxd_readonly"
}

variable "clerk_secret_key" {
  type      = string
  sensitive = true
}

variable "clerk_webhook_signing_secret" {
  type      = string
  sensitive = true
}

variable "spotify_client_id" {
  type      = string
  sensitive = true
  default   = ""
}

variable "spotify_client_secret" {
  type      = string
  sensitive = true
  default   = ""
}

variable "google_places_api_key" {
  type      = string
  sensitive = true
  default   = ""
}

variable "anthropic_api_key" {
  type      = string
  sensitive = true
  default   = ""
}

variable "resend_api_key" {
  type      = string
  sensitive = true
  default   = ""
}

variable "reports_email" {
  type    = string
  default = ""
}
