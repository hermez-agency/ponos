import { z } from "zod"

export const GithubInstallation = z.object({
  id: z.int(),
  account: z.string(),
  selection: z.string().describe("`all`, or `selected` when the repositories were picked one by one."),
  repositories: z.array(z.string()),
  error: z.string(),
}).describe("One account a GitHub App is installed on, and what it reaches there.")

export const GithubApp = z.object({
  slug: z.string(),
  name: z.string(),
  owner: z.string(),
  url: z.string(),
  settings_url: z.string(),
  install_url: z.string(),
  installations: z.array(GithubInstallation),
  error: z.string(),
}).describe("A GitHub App this console created — names and places, never a key.")

export const Missing = z.object({
  permission: z.string(),
  level: z.string(),
})

export const GithubTokenCheck = z.object({
  login: z.string(),
  kind: z.enum(["classic", "fine-grained"]),
  repositories: z.array(z.string()),
  writable: z.array(z.string()),
  missing: z.array(Missing),
  warnings: z.array(z.string()),
  ok: z.boolean(),
}).describe("What a personal access token was found to be able to do — see `github_token.check`.")

export const GithubToken = z.object({
  configured: z.boolean(),
  source: z.string(),
  mode: z.string(),
  vault: z.string(),
  create_url: z.string(),
  check: GithubTokenCheck.optional(),
  error: z.string().optional(),
}).describe("The token as the console shows it: where it comes from, never the value.")

export const Github = z.object({
  apps: z.array(GithubApp),
  token: GithubToken,
}).describe("The GitHub Apps this console created, and the token beside them.")

export const GithubDisconnected = z.object({
  forgotten: z.string().describe("The app's slug."),
  settings_url: z.string().describe("Where GitHub deletes it: forgetting it here does not."),
})

export const GithubManifest = z.object({
  action: z.string(),
  manifest: z.string(),
  state: z.string(),
}).describe("What the page posts to GitHub to create an app: where, and the manifest.")

export const GithubTokenForgotten = z.object({
  forgotten: z.boolean(),
  tokens_url: z.string().describe("Where GitHub revokes it: forgetting it here does not."),
})

export const GithubTokenSaved = z.object({
  login: z.string(),
  kind: z.enum(["classic", "fine-grained"]),
  repositories: z.array(z.string()),
  writable: z.array(z.string()),
  missing: z.array(Missing),
  warnings: z.array(z.string()),
  ok: z.boolean(),
  saved: z.boolean(),
}).describe("A pasted token, checked: kept only when a code ticket can work with it.")
