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
}

resource "cloudflare_zone" "joeym_org" {
  account = local.cloudflare_account
  name    = "joeym.org"
}

# --- Root A records (site + subdomains, all pointing at same IP) ---

resource "cloudflare_dns_record" "joeym_root" {
  zone_id = cloudflare_zone.joeym_org.id
  name    = "@"
  type    = "A"
  content = "35.190.30.248"
  ttl     = 14400
  proxied = false
}

resource "cloudflare_dns_record" "joeym_www" {
  zone_id = cloudflare_zone.joeym_org.id
  name    = "www"
  type    = "A"
  content = "35.190.30.248"
  ttl     = 14400
  proxied = false
}

resource "cloudflare_dns_record" "joeym_crosswords" {
  zone_id = cloudflare_zone.joeym_org.id
  name    = "crosswords"
  type    = "A"
  content = "35.190.30.248"
  ttl     = 14400
  proxied = false
}

resource "cloudflare_dns_record" "joeym_knight_spiral" {
  zone_id = cloudflare_zone.joeym_org.id
  name    = "knight-spiral"
  type    = "A"
  content = "35.190.30.248"
  ttl     = 14400
  proxied = false
}

resource "cloudflare_dns_record" "joeym_combinators" {
  zone_id = cloudflare_zone.joeym_org.id
  name    = "combinators"
  type    = "A"
  content = "35.190.30.248"
  ttl     = 14400
  proxied = false
}

resource "cloudflare_dns_record" "joeym_lok_solver" {
  zone_id = cloudflare_zone.joeym_org.id
  name    = "lok-solver"
  type    = "A"
  content = "35.190.30.248"
  ttl     = 14400
  proxied = false
}

resource "cloudflare_dns_record" "joeym_quickerpass" {
  zone_id = cloudflare_zone.joeym_org.id
  name    = "quickerpass"
  type    = "A"
  content = "35.190.30.248"
  ttl     = 14400
  proxied = false
}

resource "cloudflare_dns_record" "joeym_wordsearch" {
  zone_id = cloudflare_zone.joeym_org.id
  name    = "wordsearch"
  type    = "A"
  content = "35.190.30.248"
  ttl     = 14400
  proxied = false
}

# --- Fastmail: MX ---

resource "cloudflare_dns_record" "joeym_mx1" {
  zone_id  = cloudflare_zone.joeym_org.id
  name     = "@"
  type     = "MX"
  content  = "in1-smtp.messagingengine.com"
  priority = 10
  ttl      = 14400
}

resource "cloudflare_dns_record" "joeym_mx2" {
  zone_id  = cloudflare_zone.joeym_org.id
  name     = "@"
  type     = "MX"
  content  = "in2-smtp.messagingengine.com"
  priority = 20
  ttl      = 14400
}

# --- Fastmail: SPF ---

resource "cloudflare_dns_record" "joeym_spf" {
  zone_id = cloudflare_zone.joeym_org.id
  name    = "@"
  type    = "TXT"
  content = "v=spf1 include:spf.messagingengine.com ?all"
  ttl     = 14400
}

# --- Fastmail: DKIM (fm1/fm2/fm3) ---

resource "cloudflare_dns_record" "joeym_dkim_fm1" {
  zone_id = cloudflare_zone.joeym_org.id
  name    = "fm1._domainkey"
  type    = "CNAME"
  content = "fm1.joeym.org.dkim.fmhosted.com"
  ttl     = 14400
  proxied = false
}

resource "cloudflare_dns_record" "joeym_dkim_fm2" {
  zone_id = cloudflare_zone.joeym_org.id
  name    = "fm2._domainkey"
  type    = "CNAME"
  content = "fm2.joeym.org.dkim.fmhosted.com"
  ttl     = 14400
  proxied = false
}

resource "cloudflare_dns_record" "joeym_dkim_fm3" {
  zone_id = cloudflare_zone.joeym_org.id
  name    = "fm3._domainkey"
  type    = "CNAME"
  content = "fm3.joeym.org.dkim.fmhosted.com"
  ttl     = 14400
  proxied = false
}

# =========================================================================
# boobtree.com
# =========================================================================

resource "cloudflare_zone" "boobtree_com" {
  account = local.cloudflare_account
  name    = "boobtree.com"
}

resource "cloudflare_dns_record" "boobtree_root" {
  zone_id = cloudflare_zone.boobtree_com.id
  name    = "@"
  type    = "A"
  content = "35.190.30.248"
  ttl     = 14400
  proxied = false
}

# =========================================================================
# passthepic.com
# =========================================================================

resource "cloudflare_zone" "passthepic_com" {
  account = local.cloudflare_account
  name    = "passthepic.com"
}

resource "cloudflare_dns_record" "passthepic_root" {
  zone_id = cloudflare_zone.passthepic_com.id
  name    = "@"
  type    = "A"
  content = "35.190.30.248"
  ttl     = 14400
  proxied = false
}
