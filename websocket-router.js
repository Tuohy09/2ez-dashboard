// A single upgrade listener prevents one terminal from rejecting another's path.
export function attachWebSocketRouter(server, routes) {
  const upgrade = (req, socket, head) => {
    const handler = routes.get(req.url)
    if (!handler) return socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
    handler(req, socket, head)
  }
  server.on('upgrade', upgrade)
  return () => server.off('upgrade', upgrade)
}
