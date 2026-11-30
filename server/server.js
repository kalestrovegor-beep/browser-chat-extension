const http = require("http");
const { WebSocketServer, WebSocket } = require("ws");

const port = Number(process.env.PORT || 3000);
const rooms = new Map();

const server = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("Browser Chat signaling server is running");
});

const wss = new WebSocketServer({ server });

function roomPeers(roomId) {
  if (!rooms.has(roomId)) rooms.set(roomId, new Set());
  return rooms.get(roomId);
}

wss.on("connection", socket => {
  socket.roomId = null;
  socket.userId = null;

  socket.on("message", raw => {
    let message;
    try { message = JSON.parse(raw); } catch { return; }

    if (message.type === "join") {
      if (socket.roomId) roomPeers(socket.roomId).delete(socket);
      socket.roomId = String(message.roomId || "").trim().slice(0, 64);
      socket.userId = String(message.userId || "anonymous").slice(0, 64);
      if (!socket.roomId) return;

      const peers = roomPeers(socket.roomId);
      peers.add(socket);

      socket.send(JSON.stringify({
        type: "members",
        members: [...peers].map(peer => peer.userId).filter(id => id !== socket.userId)
      }));

      peers.forEach(peer => {
        if (peer !== socket && peer.readyState === WebSocket.OPEN) {
          peer.send(JSON.stringify({ type: "peer_joined", userId: socket.userId }));
        }
      });
      return;
    }

    if (!socket.roomId) return;

    const peers = roomPeers(socket.roomId);
    peers.forEach(peer => {
      if (peer !== socket && peer.readyState === WebSocket.OPEN) {
        peer.send(JSON.stringify({ ...message, userId: socket.userId }));
      }
    });
  });

  socket.on("close", () => {
    if (!socket.roomId) return;
    const peers = roomPeers(socket.roomId);
    peers.delete(socket);
    peers.forEach(peer => {
      if (peer.readyState === WebSocket.OPEN) {
        peer.send(JSON.stringify({ type: "peer_left", userId: socket.userId }));
      }
    });
  });
});

server.listen(port, () => console.log(`Signaling server listening on port ${port}`));
