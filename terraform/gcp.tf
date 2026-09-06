provider "google" {
  project               = "prefab-conquest-186122"
  billing_project       = "prefab-conquest-186122"
  user_project_override = true
  region                = "us-central1"
  zone                  = "us-central1-a"
}

provider "google-beta" {
  project               = "prefab-conquest-186122"
  billing_project       = "prefab-conquest-186122"
  user_project_override = true
  region                = "us-central1"
  zone                  = "us-central1-a"
}

data "google_client_config" "default" {}

// Project-wide API enablement, consumed by firebase.tf, gke.tf and cloudsql.tf.
resource "google_project_service" "default" {
  for_each = toset([
    "cloudbilling.googleapis.com",
    "cloudresourcemanager.googleapis.com",
    "container.googleapis.com",
    "dns.googleapis.com",
    "firebase.googleapis.com",
    "sqladmin.googleapis.com",
  ])
  service = each.key
}

resource "google_compute_global_address" "joeym-org-ip" {
  name = "joeym-org-ip"
}

// HTTP to HTTPS redirect
resource "google_compute_global_forwarding_rule" "forwarding-rule" {
  name = "joeym-org-http"

  ip_address  = google_compute_global_address.joeym-org-ip.self_link
  ip_protocol = "TCP"
  port_range  = "80"

  target = google_compute_target_http_proxy.http-proxy.self_link
}

resource "google_compute_target_http_proxy" "http-proxy" {
  name    = "joeym-org-http"
  url_map = google_compute_url_map.http-redirect-map.id
}

resource "google_compute_url_map" "http-redirect-map" {
  name = "joeym-org-http-redirect"

  default_url_redirect {
    https_redirect         = true
    redirect_response_code = "MOVED_PERMANENTLY_DEFAULT"
    strip_query            = true
  }
}

// HTTPS setup
resource "google_compute_global_forwarding_rule" "forwarding-rule-https" {
  name        = "joeym-org-https"
  target      = google_compute_target_https_proxy.https-proxy.self_link
  ip_address  = google_compute_global_address.joeym-org-ip.self_link
  ip_protocol = "TCP"
  port_range  = "443"
}

resource "google_compute_target_https_proxy" "https-proxy" {
  name             = "joeym-org"
  url_map          = google_compute_url_map.url-map.id
  ssl_certificates = [for cert in google_compute_managed_ssl_certificate.ssl_cert : cert.self_link]
}

resource "google_compute_managed_ssl_certificate" "ssl_cert" {
  for_each = toset(keys(local.websites))
  name     = "ssl-cert-${replace(each.value, ".", "-")}"

  managed {
    domains = [each.value]
  }
}

resource "google_compute_url_map" "url-map" {
  name            = "url-map"
  default_service = google_compute_backend_bucket.backend-bucket["joeym.org"].id

  dynamic "host_rule" {
    for_each = toset(keys(local.websites))
    content {
      hosts        = [host_rule.value]
      path_matcher = replace(host_rule.value, ".", "-")
    }
  }

  dynamic "path_matcher" {
    for_each = [for d in toset(keys(local.websites)) : d]
    content {
      name            = replace(path_matcher.value, ".", "-")
      default_service = google_compute_backend_bucket.backend-bucket[path_matcher.value].id
    }
  }

  lifecycle {
    create_before_destroy = true
  }
}

// Backends and buckets
resource "google_compute_backend_bucket" "backend-bucket" {
  for_each    = toset(keys(local.websites))
  name        = replace(each.value, ".", "-")
  bucket_name = google_storage_bucket.bucket[each.value].name
  enable_cdn  = true
}

resource "google_storage_bucket" "bucket" {
  for_each = toset(keys(local.websites))
  name     = replace(each.value, ".", "-")
  location = "US"

  website {
    main_page_suffix = "index.html"
    not_found_page   = "index.html"
  }
}
resource "google_storage_bucket_iam_member" "public_read" {
  for_each = toset(keys(local.websites))
  bucket   = google_storage_bucket.bucket[each.value].name
  role     = "roles/storage.objectViewer"
  member   = "allUsers"
}
