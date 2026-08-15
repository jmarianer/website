terraform {
  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.21.1"
    }
  }
}

locals {
  cloudflare_account = {
    id = "902f9ea3332ab8ccec26ab9d55aa5949"
  }

  # Cloudflare zone => subdomains that get an A record to the GCP LB IP ("" = zone apex, "@").
  zone_subdomains = {
    "joeym.org" = [
      "", "crosswords", "combinators", "quickerpass", "wordsearch", "lok-solver", "knight-spiral",
    ]
    "boobtree.com"   = [""]
    "passthepic.com" = [""]
  }

  # One A record per (zone, subdomain) pair in zone_subdomains, keyed by full domain name.
  websites = merge([
    for zone, subdomains in local.zone_subdomains : {
      for sub in subdomains : (sub == "" ? zone : "${sub}.${zone}") => {
        zone = zone
        name = sub == "" ? "@" : sub
      }
    }
  ]...)
}

# Zones and A records
resource "cloudflare_zone" "zone" {
  for_each = toset(keys(local.zone_subdomains))
  account  = local.cloudflare_account
  name     = each.value
}

resource "cloudflare_dns_record" "root" {
  for_each = local.websites
  zone_id  = cloudflare_zone.zone[each.value.zone].id
  name     = each.value.name
  type     = "A"
  content  = google_compute_global_address.joeym-org-ip.address
  ttl      = 14400
  proxied  = false
}

resource "cloudflare_dns_record" "joeym_www" {
  zone_id = cloudflare_zone.zone["joeym.org"].id
  name    = "www"
  type    = "A"
  content = google_compute_global_address.joeym-org-ip.address
  ttl     = 14400
  proxied = false
}

# --- Fastmail: MX ---

resource "cloudflare_dns_record" "joeym_mx1" {
  zone_id  = cloudflare_zone.zone["joeym.org"].id
  name     = "@"
  type     = "MX"
  content  = "in1-smtp.messagingengine.com"
  priority = 10
  ttl      = 14400
}

resource "cloudflare_dns_record" "joeym_mx2" {
  zone_id  = cloudflare_zone.zone["joeym.org"].id
  name     = "@"
  type     = "MX"
  content  = "in2-smtp.messagingengine.com"
  priority = 20
  ttl      = 14400
}

# --- Fastmail: SPF ---

resource "cloudflare_dns_record" "joeym_spf" {
  zone_id = cloudflare_zone.zone["joeym.org"].id
  name    = "@"
  type    = "TXT"
  content = "v=spf1 include:spf.messagingengine.com ?all"
  ttl     = 14400
}

# --- Fastmail: DKIM (fm1/fm2/fm3) ---

resource "cloudflare_dns_record" "joeym_dkim_fm1" {
  zone_id = cloudflare_zone.zone["joeym.org"].id
  name    = "fm1._domainkey"
  type    = "CNAME"
  content = "fm1.joeym.org.dkim.fmhosted.com"
  ttl     = 14400
  proxied = false
}

resource "cloudflare_dns_record" "joeym_dkim_fm2" {
  zone_id = cloudflare_zone.zone["joeym.org"].id
  name    = "fm2._domainkey"
  type    = "CNAME"
  content = "fm2.joeym.org.dkim.fmhosted.com"
  ttl     = 14400
  proxied = false
}

resource "cloudflare_dns_record" "joeym_dkim_fm3" {
  zone_id = cloudflare_zone.zone["joeym.org"].id
  name    = "fm3._domainkey"
  type    = "CNAME"
  content = "fm3.joeym.org.dkim.fmhosted.com"
  ttl     = 14400
  proxied = false
}