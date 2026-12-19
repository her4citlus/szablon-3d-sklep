/* Plik wygenerowany przez Payload, zmieniony: POST/PATCH/PUT idą przez bramkę przesyłania plików. */
/* Przy ponownym generowaniu zachowaj `zOchronaPrzesylania` (src/lib/bezpieczenstwo/przesylanie.ts). */
import config from '@payload-config'
import '@payloadcms/next/css'
import {
  REST_DELETE,
  REST_GET,
  REST_OPTIONS,
  REST_PATCH,
  REST_POST,
  REST_PUT,
} from '@payloadcms/next/routes'
import { getPayload } from 'payload'

import { zOchronaPrzesylania } from '@/lib/bezpieczenstwo/przesylanie'

// Multipart na kolekcje z `upload` tylko od administratora, zanim Payload zacznie czytać ciało.
const payloadSklepu = () => getPayload({ config })

export const GET = REST_GET(config)
export const POST = zOchronaPrzesylania(REST_POST(config), payloadSklepu)
export const DELETE = REST_DELETE(config)
export const PATCH = zOchronaPrzesylania(REST_PATCH(config), payloadSklepu)

export const PUT = zOchronaPrzesylania(REST_PUT(config), payloadSklepu)
export const OPTIONS = REST_OPTIONS(config)
