// Standalone entry point for local development or any long-running Node host
// (Render, Railway, Fly, a VM...).
import { createSocketServer } from './src/app.js';

const port = Number(process.env.PORT) || 1224;
const { server } = createSocketServer();

server.listen(port, () => {
  console.log(`chess-socket listening on http://localhost:${port}`);
});
