#!/usr/bin/env node
import { runChain } from './run-chain.mjs';

process.exitCode = await runChain('dev');
