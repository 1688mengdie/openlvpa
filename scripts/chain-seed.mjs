#!/usr/bin/env node
import { runChain } from './run-chain.mjs';

await runChain(process.argv[2], process.argv.slice(3));
