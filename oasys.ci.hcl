# The GitHub Actions runner of this repository, on the Mac that runs Oasys: `pnpm runner:oasys`.
# CI goes on without it: see "Runners" in docs/operations.md.
project "disblock" {
  environment = "ci"
  domain      = "disblock-ci.oasys"
  engine      = "native"
}

network {
  mode   = "local"
  egress = "allow-all"
}

# The keys of the GitHub App that runs the runner of Oasys itself, read from its checkout so that
# they exist only once. The App must be installed on this repository too.
secret "github" {
  from_env_file = "../../oasys/.env"
  keys = [
    "github_app_id",
    "github_app_installation_id",
    "github_app_private_key",
  ]
}

runner "oasys-ci" {
  github_url = "https://github.com/shaynlink/disblock"
  secret     = "github"
  mode       = "linux-dind"
  max        = 2
}
