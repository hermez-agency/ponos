import { expect, test } from "@playwright/test"

/* The first connection on an installation nothing was written into yet:
 * nobody has to edit a file, and the project and the demonstration ticket are
 * made on Ponos's own board.
 */

test.use({ viewport: { width: 1280, height: 900 }, locale: "en-GB", timezoneId: "UTC" })

test("on a fresh installation, the first connection reaches a project and a demonstration ticket", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Continue" }).click()
  await page.getByLabel("Email").fill("me@example.com")
  await page.getByLabel("Password", { exact: true }).fill("one I remember")
  await page.getByLabel("The same password again").fill("one I remember")
  await page.getByRole("button", { name: "Claim the console" }).click()
  await expect(page.getByTestId("setup-provider")).toBeVisible()
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled()
  await page.getByRole("button", { name: "Later" }).click()

  await expect(page.getByTestId("setup-github")).toBeVisible()
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByTestId("setup-project")).toBeVisible()
  await expect(page.getByTestId("setup-projects-known")).toHaveCount(0)
  await page.getByLabel("Project name").fill("First project")
  await page.getByRole("button", { name: "Create the project" }).click()
  await expect(page.getByText("The project “First project” is created.")).toBeVisible()
  await page.getByRole("button", { name: "Continue" }).click()

  // The context: four questions, made into a text, read again before it is saved.
  await expect(page.getByTestId("setup-context")).toBeVisible()
  await page.getByLabel("Who are you, and what do you do?").fill("I bake bread.")
  await page.reload()
  await expect(page.getByLabel("Who are you, and what do you do?")).toHaveValue("I bake bread.")
  await page.getByLabel("What must it never do without you?").fill("Spend money.")
  await page.getByRole("button", { name: "Continue" }).click()
  const text = page.getByLabel("The text Ponos will read")
  await expect(text).toHaveValue("## Who I am and what I do\n\nI bake bread.\n\n## Never without asking me\n\nSpend money.")
  await page.getByRole("button", { name: "Save", exact: true }).click()

  await expect(page.getByTestId("setup-channels")).toBeVisible()
  await page.getByRole("button", { name: "Later" }).click()
  await expect(page.getByTestId("setup-demo")).toBeVisible()
  await page.getByTestId("demo-start").click()
  await expect(page.getByTestId("demo-state")).toBeVisible()

  // Again, from the settings and in French: the context is there, never the questions over it.
  await page.goto("/?view=console/settings/read/config")
  await page.getByRole("link", { name: "Go through the first connection again" }).click()
  await page.getByRole("list", { name: "Steps" }).getByRole("button", { name: /Language and appearance/ }).click()
  await page.getByTestId("language-fr").click()
  await page.getByRole("list", { name: "Étapes" }).getByRole("button", { name: /Ton contexte/ }).click()
  const kept = page.getByLabel("Le texte que Ponos lira")
  await expect(kept).toHaveValue(/I bake bread/)
  await expect(page.getByText("Ce contexte existe déjà.")).toBeVisible()
  // Changed elsewhere meanwhile: both are shown, and nothing is written over it unseen.
  await kept.fill("Mon texte")
  await page.request.post("/api/context", { data: { text: "Écrit ailleurs" }, headers: { "X-Ponos": "1" } })
  await page.getByRole("button", { name: "Enregistrer" }).click()
  await expect(page.getByTestId("context-clash")).toContainText("Écrit ailleurs")
  expect((await (await page.request.get("/api/context")).json()).text).toBe("Écrit ailleurs")
  await page.getByRole("button", { name: "Le remplacer par le mien" }).click()
  await page.getByRole("button", { name: "Enregistrer" }).click()
  await expect(page.getByTestId("setup-channels")).toBeVisible()
  expect((await (await page.request.get("/api/context")).json()).text).toBe("Mon texte")

  // On a phone: one line and a bar, which unfold into the same steps.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole("button", { name: /Étape 7 sur 9/ }).click()
  await page.getByRole("list", { name: "Étapes" }).getByRole("button", { name: /Premier projet/ }).click()
  await expect(page.getByTestId("setup-project")).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})
