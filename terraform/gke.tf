resource "google_container_cluster" "primary" {
  name     = "primary"
  location = data.google_client_config.default.zone

  // Stated explicitly rather than defaulted: this is the same VPC the Cloud
  // SQL endpoint lives in, and that shared network is the point.
  network = data.google_compute_network.default.id

  remove_default_node_pool = true
  initial_node_count       = 1
  deletion_protection      = true

  depends_on = [google_project_service.default["container.googleapis.com"]]
}

resource "google_container_node_pool" "primary" {
  name     = "primary"
  location = google_container_cluster.primary.location
  cluster  = google_container_cluster.primary.name

  node_count = 1

  node_config {
    // e2-small is 2 vCPU (shared) / 2GB. GKE's own system pods claim roughly
    // half that RAM, so this fits a hobby workload and little else. Step up to
    // e2-medium (4GB) if pods start getting evicted.
    machine_type = "e2-small"

    // Default is 100GB pd-balanced; a single node needs nowhere near that.
    disk_size_gb = 32
    disk_type    = "pd-standard"

    // The modern alternative to narrow legacy scopes: grant cloud-platform and
    // let the node service account's IAM roles do the actual restricting.
    oauth_scopes = ["https://www.googleapis.com/auth/cloud-platform"]
  }
}
