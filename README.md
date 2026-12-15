# 2ez Dashboard

A private homelab dashboard for host metrics, Docker and Compose management, media services, file browsing, and terminal access. React renders the interface. The Node service reads host metrics and forwards requests to configured integrations.

## Development

Use Node 22.12 or newer and install the locked dependencies with `npm ci`. The backend needs Linux host interfaces for system monitoring. Each integration has its own configuration.

- `npm run dev` starts the Vite development server. For live data, run the backend separately and include the Vite origin in `DASHBOARD_ORIGINS`.
- `npm run build` produces the frontend in `dist/`.
- `npm start` serves the build and the dashboard APIs on loopback, port 3080 by default.
- `npm test` runs the Node regression suite. `npm run lint` checks the source.

## Operations

The dashboard grants administrators access to Docker and a host shell. Review the private reverse proxy, tailnet access policy, and integration configuration before deployment. [Service operations](docs/service-operations.md) covers these settings, deployment, and health checks.
