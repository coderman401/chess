// Vercel Function entry point. Vercel serves this file at /api/socket-io and
// upgrades WebSocket requests on it; clients connect with
//   io(URL, { path: '/api/socket-io/socket.io', transports: ['websocket'] })
import { createSocketServer } from '../src/app.js';

const { server } = createSocketServer();

export default server;
