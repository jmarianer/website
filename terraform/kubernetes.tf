provider "kubernetes" {
  host                   = "https://${google_container_cluster.primary.endpoint}"
  token                  = data.google_client_config.default.access_token
  cluster_ca_certificate = base64decode(google_container_cluster.primary.master_auth[0].cluster_ca_certificate)
}

resource "kubernetes_secret" "mysql_app" {
  metadata {
    name      = "mysql-app"
    namespace = "default"
  }

  data = {
    password = random_password.app.result
  }

  type = "Opaque"
}
