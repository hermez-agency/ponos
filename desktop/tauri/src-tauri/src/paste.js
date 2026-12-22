/* The Ctrl+V of an image, played again with the image in it.
 *
 * WebKitGTK sends the page an empty `paste` for a copied image. This runs in
 * the window before the console's own scripts: when the user's paste carries
 * neither a file nor text, it asks the app for the image and sends the page the
 * event a browser would have — so whatever takes a pasted image in the console
 * takes this one, and the console knows nothing of the app.
 *
 * `isTrusted` is what a gesture has and a script cannot forge: the replayed
 * event does not have it, and is not answered in turn. */
window.addEventListener(
  "paste",
  async (event) => {
    const { target, clipboardData: given } = event
    if (!event.isTrusted || !given || given.files.length || given.getData("text/plain")) return
    try {
      const encoded = await window.__TAURI_INTERNALS__.invoke("pasted_image")
      if (!encoded) return
      const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0))
      const clipboardData = new DataTransfer()
      clipboardData.items.add(new File([bytes], "image.png", { type: "image/png" }))
      target.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }))
    } catch (error) {
      console.error("the pasted image could not be read", error)
    }
  },
  true
)
