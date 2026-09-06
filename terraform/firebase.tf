// The Firebase Realtime Database shared by crosswords, boobtree, and
// passthepic. Project-wide API enablement lives in gcp.tf.

resource "google_firebase_database_instance" "default" {
  provider = google-beta
  // Unlike most resources, region is required here rather than inherited.
  region          = data.google_client_config.default.region
  instance_id     = "${data.google_client_config.default.project}-default-rtdb"
  type            = "DEFAULT_DATABASE"
  deletion_policy = "PREVENT"
}

// Security rules live in ../database.rules.jsonnet. No Terraform resource
// exists for RTDB rules -- the firebaserules API only covers Firestore and
// Storage -- so push them through the database's own management endpoint
// whenever the file changes.
resource "terraform_data" "database_rules" {
  triggers_replace = filesha256("${path.module}/../database.rules.jsonnet")

  provisioner "local-exec" {
    command = <<-EOT
      jsonnet ${path.module}/../database.rules.jsonnet | \
      curl -sf -X PUT \
        -H "Authorization: Bearer $(gcloud auth print-access-token)" \
        --data-binary @- \
        "${google_firebase_database_instance.default.database_url}/.settings/rules.json"
    EOT
  }
}
