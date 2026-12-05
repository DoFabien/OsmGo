// Google Play release helpers, used by the release-android workflow:
//
//   node scripts/google-play.mjs check-whats-new X.Y.Z
//       Validates distribution/whatsnew/X.Y.Z/<language>.txt.
//
//   GOOGLE_PLAY_ACCESS_TOKEN=... \
//   node scripts/google-play.mjs upload-internal X.Y.Z path/to/osmgo-X.Y.Z.aab
//       Uploads the bundle to the internal testing track with those texts.
//
// Only Node built-ins are used, so the workflow runs it without npm ci.
// Promotion beyond the internal track stays a manual Play Console action.

import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const PACKAGE_NAME = 'fr.dogeo.osmgo'
export const INTERNAL_TRACK = 'internal'
export const REQUIRED_LANGUAGES = ['en-US', 'fr-FR']
export const MAX_WHATS_NEW_LENGTH = 500
export const PLAY_API_ROOT = 'https://androidpublisher.googleapis.com'

const repositoryDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '..'
)
export const whatsNewRoot = path.join(repositoryDir, 'distribution', 'whatsnew')

const LANGUAGE_FILE = /^([a-z]{2,3}(?:-[A-Z]{2})?)\.txt$/

/**
 * Reads the "What's new" texts of a version, one file per Play language.
 * Throws when the folder, a required language or a text is missing, or when
 * a text is longer than Google Play accepts.
 * @returns {{ language: string, text: string }[]}
 */
export function readWhatsNew(version, root = whatsNewRoot) {
    const directory = path.join(root, version)
    const shown = path.relative(repositoryDir, directory) || directory
    if (!existsSync(directory) || !statSync(directory).isDirectory()) {
        throw new Error(`Missing the "What's new" folder ${shown}.`)
    }

    const notes = []
    for (const fileName of readdirSync(directory).sort()) {
        const match = LANGUAGE_FILE.exec(fileName)
        if (!match) {
            throw new Error(
                `Unexpected file ${shown}/${fileName}: use <language>.txt, such as en-US.txt.`
            )
        }
        const text = readFileSync(path.join(directory, fileName), 'utf8')
            .replace(/^﻿/, '')
            .replace(/\r\n/g, '\n')
            .trim()
        if (!text) {
            throw new Error(`${shown}/${fileName} is empty.`)
        }
        // Google Play counts characters, not bytes.
        const length = [...text].length
        if (length > MAX_WHATS_NEW_LENGTH) {
            throw new Error(
                `${shown}/${fileName} has ${length} characters; Google Play accepts ${MAX_WHATS_NEW_LENGTH}.`
            )
        }
        notes.push({ language: match[1], text })
    }

    const missing = REQUIRED_LANGUAGES.filter(
        (language) => !notes.some((note) => note.language === language)
    )
    if (missing.length > 0) {
        throw new Error(
            `${shown} needs ${missing.map((language) => `${language}.txt`).join(' and ')}.`
        )
    }
    return notes
}

/**
 * Uploads a bundle to the internal track in one Play edit and commits it.
 * The edit is deleted when any step fails, so nothing is half published.
 * @returns {Promise<{ editId: string, versionCode: number }>}
 */
export async function uploadToInternalTrack({
    accessToken,
    bundlePath,
    version,
    releaseNotes,
    packageName = PACKAGE_NAME,
    apiRoot = PLAY_API_ROOT,
    fetchImpl = fetch,
}) {
    if (!accessToken) {
        throw new Error('A Google Play access token is required.')
    }
    const bundle = readFileSync(bundlePath)
    const bundleSha256 = createHash('sha256').update(bundle).digest('hex')
    const application = `applications/${encodeURIComponent(packageName)}`
    const editsUrl = `${apiRoot}/androidpublisher/v3/${application}/edits`

    const call = async (method, url, { json, body, headers = {} } = {}) => {
        const response = await fetchImpl(url, {
            method,
            headers: {
                Authorization: `Bearer ${accessToken}`,
                ...(json === undefined
                    ? {}
                    : { 'Content-Type': 'application/json' }),
                ...headers,
            },
            body: json === undefined ? body : JSON.stringify(json),
        })
        if (!response.ok) {
            const detail = (await response.text()).slice(0, 2000)
            throw new Error(
                `Google Play ${method} ${new URL(url).pathname} failed with ${response.status}: ${detail}`
            )
        }
        return response
    }

    const edit = await (await call('POST', editsUrl, { json: {} })).json()
    const editUrl = `${editsUrl}/${encodeURIComponent(edit.id)}`
    try {
        // A resumable session accepts bundles of any size.
        const session = await call(
            'POST',
            `${apiRoot}/upload/androidpublisher/v3/${application}/edits/${encodeURIComponent(edit.id)}/bundles?uploadType=resumable`,
            {
                headers: {
                    'X-Upload-Content-Type': 'application/octet-stream',
                    'X-Upload-Content-Length': String(bundle.length),
                },
            }
        )
        const uploadUrl = session.headers.get('location')
        if (!uploadUrl) {
            throw new Error('Google Play did not return an upload session.')
        }
        const uploaded = await (
            await call('PUT', uploadUrl, {
                body: bundle,
                headers: { 'Content-Type': 'application/octet-stream' },
            })
        ).json()
        if (uploaded.sha256 && uploaded.sha256 !== bundleSha256) {
            throw new Error(
                'The bundle Google Play received does not match the local file.'
            )
        }
        if (!Number.isInteger(uploaded.versionCode)) {
            throw new Error('Google Play did not return a version code.')
        }

        await call('PUT', `${editUrl}/tracks/${INTERNAL_TRACK}`, {
            json: {
                track: INTERNAL_TRACK,
                releases: [
                    {
                        name: version,
                        versionCodes: [String(uploaded.versionCode)],
                        status: 'completed',
                        releaseNotes,
                    },
                ],
            },
        })
        await call('POST', `${editUrl}:commit`)
        return { editId: edit.id, versionCode: uploaded.versionCode }
    } catch (error) {
        await fetchImpl(editUrl, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${accessToken}` },
        }).catch(() => undefined)
        throw error
    }
}

async function main([command, version, bundlePath]) {
    if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) {
        throw new Error(
            'Usage: google-play.mjs check-whats-new X.Y.Z | upload-internal X.Y.Z <bundle.aab>'
        )
    }
    const releaseNotes = readWhatsNew(version)
    if (command === 'check-whats-new') {
        for (const { language, text } of releaseNotes) {
            console.log(`${language}: ${[...text].length} characters`)
        }
        return
    }
    if (command === 'upload-internal' && bundlePath) {
        const { versionCode } = await uploadToInternalTrack({
            accessToken: process.env.GOOGLE_PLAY_ACCESS_TOKEN,
            bundlePath,
            version,
            releaseNotes,
        })
        console.log(
            `OsmGo ${version} (version code ${versionCode}) is on the ${INTERNAL_TRACK} track.`
        )
        return
    }
    throw new Error(`Unknown command: ${command ?? '(none)'}`)
}

if (
    process.argv[1] &&
    import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
    main(process.argv.slice(2)).catch((error) => {
        console.error(error.message)
        process.exitCode = 1
    })
}
