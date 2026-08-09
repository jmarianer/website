// The Firebase Realtime Database shared by crosswords, boobtree, and
// passthepic.

// Firebase complains about quotas here so leaving this clickopsy.
// resource "google_firebase_database_instance" "default" {
//   provider    = google-beta
//   region      = "us-central1"
//   instance_id = "prefab-conquest-186122-default-rtdb"
//   type        = "DEFAULT_DATABASE"
// }

// Security rules live in ../database.rules.json (symlinked into crosswords/
// and boobtree/ so their emulators enforce the same rules the production
// database does). No Terraform resource exists for RTDB rules -- the
// firebaserules API only covers Firestore and Storage -- so push them
// through the database's own management endpoint whenever the file changes.
resource "terraform_data" "database_rules" {
  triggers_replace = filesha256("${path.module}/../database.rules.jsonnet")

  provisioner "local-exec" {
    command = <<-EOT
      jsonnet ${path.module}/../database.rules.jsonnet | \
      curl -sf -X PUT \
        -H "Authorization: Bearer $(gcloud auth print-access-token)" \
        --data-binary @- \
        "https://prefab-conquest-186122-default-rtdb.firebaseio.com/.settings/rules.json"
    EOT
    // TODO: Once the database instance works, replace the URL above with
    //  "${google_firebase_database_instance.default.database_url}/.settings/rules.json"
  }
}
