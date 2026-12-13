// Starts the built API against the local development database. Run: npm run dev:local -w @justice/api
import { useLocalDb } from './local-env.mjs';
useLocalDb();
await import('../dist/src/main.js');
