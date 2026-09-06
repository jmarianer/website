// A minimal Cloud SQL for MySQL instance: smallest tier, single zone, reached
resource "google_sql_database_instance" "mysql" {
  name             = "mysql"
  database_version = "MYSQL_8_0"

  deletion_protection = true

  settings {
    tier              = "db-f1-micro"
    availability_type = "ZONAL"
    disk_size         = 10
    disk_type         = "PD_HDD"

    ip_configuration {
      ipv4_enabled = false
      ssl_mode     = "ENCRYPTED_ONLY"

      psc_config {
        psc_enabled               = true
        allowed_consumer_projects = [data.google_client_config.default.project]
      }
    }

    backup_configuration {
      enabled = false
    }

    deletion_protection_enabled = true
  }

  depends_on = [google_project_service.default["sqladmin.googleapis.com"]]
}

resource "google_compute_address" "mysql_psc" {
  name         = "mysql-psc"
  subnetwork   = data.google_compute_subnetwork.default.id
  address_type = "INTERNAL"
}

resource "google_compute_forwarding_rule" "mysql_psc" {
  name       = "mysql-psc"
  network    = data.google_compute_network.default.id
  ip_address = google_compute_address.mysql_psc.self_link
  target     = google_sql_database_instance.mysql.psc_service_attachment_link

  // Required, and must stay empty. Omitting it defaults to EXTERNAL, which the
  // API rejects for a rule targeting a service attachment.
  load_balancing_scheme = ""
}

resource "google_dns_managed_zone" "sql" {
  name        = "cloudsql-psc"
  dns_name    = "sql.goog."
  description = "Resolves Cloud SQL PSC instance names to their in-VPC endpoints"
  visibility  = "private"

  private_visibility_config {
    networks {
      network_url = data.google_compute_network.default.id
    }
  }

  depends_on = [google_project_service.default["dns.googleapis.com"]]
}

resource "google_dns_record_set" "mysql_psc" {
  name         = google_sql_database_instance.mysql.dns_name
  managed_zone = google_dns_managed_zone.sql.name
  type         = "A"
  ttl          = 300
  rrdatas      = [google_compute_address.mysql_psc.address]
}

resource "google_sql_database" "app" {
  name     = "app"
  instance = google_sql_database_instance.mysql.name

  // MySQL 8 default; spelled out because the provider's own default is the
  // older utf8 alias, which is not real UTF-8.
  charset   = "utf8mb4"
  collation = "utf8mb4_0900_ai_ci"
}

resource "random_password" "app" {
  length  = 32
  special = true
  // Trimmed of quotes/backslashes so the value stays paste-safe in a shell or
  // a connection string.
  override_special = "!#$%&*()-_=+[]{}<>:?"
}

resource "google_sql_user" "app" {
  name     = "app"
  instance = google_sql_database_instance.mysql.name
  host     = "%"
  password = random_password.app.result
}

output "mysql_connection_name" {
  description = "Instance connection name, as passed to the Cloud SQL Auth Proxy."
  value       = google_sql_database_instance.mysql.connection_name
}

output "mysql_app_password" {
  description = "Password for the 'app' MySQL user. Read with: tofu output -raw mysql_app_password"
  value       = random_password.app.result
  sensitive   = true
}

output "mysql_psc_address" {
  description = "In-VPC address of the PSC endpoint; connect here from GKE."
  value       = google_compute_address.mysql_psc.address
}

// Admin access: from a pod, run
//     cloud-sql-proxy --psc $(tofu output -raw mysql_connection_name)
