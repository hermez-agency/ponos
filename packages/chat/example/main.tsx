import { createRoot } from "react-dom/client"

import { App } from "./app.tsx"
// oxlint-disable-next-line import/no-unassigned-import -- the stylesheet is what it is for
import "./style.css"

const root = document.getElementById("root")
// `?language=fr` opens it in French; the header switches.
if (root) createRoot(root).render(<App initial={location.search.includes("language=fr") ? "fr" : "en"} />)
