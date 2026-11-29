#!/usr/bin/env node
// Package runners pass the destination before flags. Keep the regular CLI's verb-based interface.
if (process.argv[2] && !['--help', '-h', '--version'].includes(process.argv[2])) process.argv.splice(2, 0, 'create');
await import('./cli.mjs');
