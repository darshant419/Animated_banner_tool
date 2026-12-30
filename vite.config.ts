import { defineConfig, type ProxyOptions } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
// The PM tool's login API only answers web pages on its allowed list, so sign-in
// goes through /pm-auth and is forwarded to it: by Vite here, by Netlify when hosted
// (public/_redirects).
const pmAuthProxy: Record<string, ProxyOptions> = {
  '/pm-auth': {
    target: 'https://projectmanagement.medtrixhealthcare.com',
    changeOrigin: true,
    secure: true,
    rewrite: (path) => path.replace(/^\/pm-auth/, '/pmtoolAPI_pub'),
    configure: (proxy) => {
      proxy.on('proxyReq', (req) => req.removeHeader('origin'))
    },
  },
}

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  preview: { proxy: pmAuthProxy },
  server: {
    // The direct version (no sign-in, Owner powers) must not be reachable from
    // other computers on the network, so it listens on this computer only.
    host: mode === 'direct' ? 'localhost' : true,
    proxy: pmAuthProxy,
  },
}))
