// The Firebase Realtime Database shared by crosswords, boobtree, and
// passthepic.

resource "google_project_service" "default" {
  for_each = toset([
    "cloudbilling.googleapis.com",
    "cloudresourcemanager.googleapis.com",
    "firebase.googleapis.com",
  ])
  service = each.key
}

resource "google_firebase_database_instance" "default" {
  provider        = google-beta
  region          = "us-central1"
  instance_id     = "prefab-conquest-186122-default-rtdb"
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
