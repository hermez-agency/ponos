import { z } from "zod"

export const TransferCategory = z.object({
  key: z.enum(["settings", "projects", "context", "memories", "goals", "schedules", "ideas", "skills", "tickets", "conversations"]),
  count: z.int().describe("Items of it in the archive."),
  imported: z.int().describe("Written — or, in a preview, that would be."),
  ignored: z.int().describe("Already here, identical."),
  conflicts: z.array(z.string()).describe("Already here and different: left as they are when merging, by name."),
}).describe("What one category of an archive holds, and what the import made of it.")

export const VaultName = z.object({
  name: z.string(),
  kind: z.string(),
  variables: z.array(z.string()),
  projects: z.array(z.string()),
}).describe("An entry of the vault, by name — its value never leaves the machine.")

export const SecretName = z.object({
  setting: z.string().describe("The key of `config.toml` it answers, `table.key`."),
  name: z.string().describe("The name it is kept under, in the vault or the environment."),
})

export const SecretsToType = z.object({
  vault: z.array(VaultName),
  own: z.array(z.string()),
  config: z.array(SecretName),
}).describe("What has to be typed again after an import: names, never values.")

export const Imported = z.object({
  applied: z.boolean(),
  mode: z.enum(["merge", "replace"]),
  format: z.int(),
  ponos: z.string().describe("The version that wrote the archive."),
  created: z.string(),
  available: z.array(z.string()).describe("The categories the archive holds."),
  chosen: z.array(z.string()).describe("The ones imported — or, in a preview, that would be."),
  categories: z.array(TransferCategory),
  backup: z.string().describe("The copy of `ponos.db` taken before replacing, or empty."),
  secrets: SecretsToType,
}).describe("An archive read: the preview of an import, or what the import did.")
