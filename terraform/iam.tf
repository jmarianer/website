resource "google_project_iam_member" "apronymaniac_gke" {
  project = data.google_client_config.default.project
  role    = "roles/container.developer"
  member  = "user:apronymaniac@gmail.com"
}
