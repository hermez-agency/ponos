#!/usr/bin/env node
import { run } from "./command.ts"

const { code, out, err } = run(process.argv.slice(2))
if (out) console.log(out)
if (err) console.error(err)
process.exitCode = code
