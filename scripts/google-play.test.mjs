import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    rmSync,
    writeFileSync,
} from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
    MAX_WHATS_NEW_LENGTH,
    readWhatsNew,
    uploadToTrack,
    whatsNewRoot,
} from './google-play.mjs'

const temporary = mkdtempSync(path.join(tmpdir(), 'osmgo-google-play-'))

function writeVersion(version, files) {
    const directory = path.join(temporary, version)
    mkdirSync(directory, { recursive: true })
    for (const [name, text] of Object.entries(files)) {
        writeFileSync(path.join(directory, name), text)
    }
}

try {
    // "What's new" validation.
    writeVersion('1.0.0', {
        'en-US.txt': `${String.fromCharCode(0xfeff)}  Faster map.\r\n\r\n`,
        'fr-FR.txt': `${'é'.repeat(MAX_WHATS_NEW_LENGTH)}\n`,
        'de-DE.txt': 'Schnellere Karte.',
    })
    assert.deepEqual(readWhatsNew('1.0.0', temporary), [
        { language: 'de-DE', text: 'Schnellere Karte.' },
        { language: 'en-US', text: 'Faster map.' },
        { language: 'fr-FR', text: 'é'.repeat(MAX_WHATS_NEW_LENGTH) },
    ])

    // The texts are optional, in any number of languages.
    assert.deepEqual(readWhatsNew('9.9.9', temporary), [])
    writeVersion('1.0.1', { 'en-US.txt': 'Fix.' })
    assert.deepEqual(readWhatsNew('1.0.1', temporary), [
        { language: 'en-US', text: 'Fix.' },
    ])

    writeVersion('1.0.2', {
        'en-US.txt': 'x'.repeat(MAX_WHATS_NEW_LENGTH + 1),
        'fr-FR.txt': 'Correctif.',
    })
    assert.throws(
        () => readWhatsNew('1.0.2', temporary),
        /501 characters; Google Play accepts 500/
    )

    writeVersion('1.0.3', { 'en-US.txt': ' \n', 'fr-FR.txt': 'Correctif.' })
    assert.throws(() => readWhatsNew('1.0.3', temporary), /empty/)

    writeVersion('1.0.4', {
        'en-US.txt': 'Fix.',
        'fr-FR.txt': 'Correctif.',
        'fr.md': 'Correctif.',
    })
    assert.throws(() => readWhatsNew('1.0.4', temporary), /Unexpected file/)

    // Every committed version folder must be valid.
    if (existsSync(whatsNewRoot)) {
        for (const entry of readdirSync(whatsNewRoot, {
            withFileTypes: true,
        })) {
            if (entry.isDirectory()) {
                readWhatsNew(entry.name)
            }
        }
    }

    // Upload against a local stand-in for the Play Developer API.
    const bundlePath = path.join(temporary, 'osmgo-1.0.0.aab')
    const bundle = Buffer.from('signed bundle bytes')
    writeFileSync(bundlePath, bundle)
    const bundleSha256 = createHash('sha256').update(bundle).digest('hex')
    const releaseNotes = readWhatsNew('1.0.0', temporary)

    async function withPlayApi(options, run) {
        const requests = []
        const server = createServer((request, response) => {
            const chunks = []
            request.on('data', (chunk) => chunks.push(chunk))
            request.on('end', () => {
                const body = Buffer.concat(chunks)
                const url = new URL(request.url, 'http://localhost')
                requests.push({
                    method: request.method,
                    path: url.pathname + url.search,
                    headers: request.headers,
                    body,
                })
                const reply = (status, json, headers = {}) => {
                    response.writeHead(status, {
                        'Content-Type': 'application/json',
                        ...headers,
                    })
                    response.end(JSON.stringify(json ?? {}))
                }
                const base = '/androidpublisher/v3/applications/fr.dogeo.osmgo'
                if (
                    request.method === 'POST' &&
                    url.pathname === `${base}/edits`
                ) {
                    return reply(200, { id: 'edit-1' })
                }
                if (
                    request.method === 'POST' &&
                    url.pathname ===
                        '/upload/androidpublisher/v3/applications/fr.dogeo.osmgo/edits/edit-1/bundles'
                ) {
                    const { port } = server.address()
                    return reply(
                        200,
                        {},
                        {
                            Location: `http://127.0.0.1:${port}/upload-session/1`,
                        }
                    )
                }
                if (
                    request.method === 'PUT' &&
                    url.pathname === '/upload-session/1'
                ) {
                    return reply(200, {
                        versionCode: 1796489108,
                        sha256: options.uploadedSha256 ?? bundleSha256,
                    })
                }
                if (
                    request.method === 'PUT' &&
                    url.pathname.startsWith(`${base}/edits/edit-1/tracks/`)
                ) {
                    return reply(200, JSON.parse(body.toString()))
                }
                if (
                    request.method === 'POST' &&
                    url.pathname === `${base}/edits/edit-1:commit`
                ) {
                    return options.commitStatus
                        ? reply(options.commitStatus, { error: 'refused' })
                        : reply(200, { id: 'edit-1' })
                }
                if (
                    request.method === 'DELETE' &&
                    url.pathname === `${base}/edits/edit-1`
                ) {
                    response.writeHead(204)
                    return response.end()
                }
                reply(404, { error: `${request.method} ${url.pathname}` })
            })
        })
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
        try {
            const { port } = server.address()
            return await run(`http://127.0.0.1:${port}`, requests)
        } finally {
            await new Promise((resolve) => server.close(resolve))
        }
    }

    const upload = (apiRoot, options = {}) =>
        uploadToTrack({
            accessToken: 'token-1',
            bundlePath,
            track: 'internal',
            releaseName: '1.0.0',
            releaseNotes,
            apiRoot,
            ...options,
        })

    // A develop build goes to the internal track, under its own name.
    await withPlayApi({}, async (apiRoot, requests) => {
        const result = await upload(apiRoot, {
            releaseName: '1.0.0-dev.abc1234',
        })
        assert.deepEqual(result, { editId: 'edit-1', versionCode: 1796489108 })
        assert.deepEqual(
            requests.map(
                ({ method, path: requestPath }) => `${method} ${requestPath}`
            ),
            [
                'POST /androidpublisher/v3/applications/fr.dogeo.osmgo/edits',
                'POST /upload/androidpublisher/v3/applications/fr.dogeo.osmgo/edits/edit-1/bundles?uploadType=resumable',
                'PUT /upload-session/1',
                'PUT /androidpublisher/v3/applications/fr.dogeo.osmgo/edits/edit-1/tracks/internal',
                'POST /androidpublisher/v3/applications/fr.dogeo.osmgo/edits/edit-1:commit',
            ]
        )
        for (const request of requests) {
            assert.equal(request.headers.authorization, 'Bearer token-1')
        }
        assert.equal(
            requests[1].headers['x-upload-content-length'],
            String(bundle.length)
        )
        assert.deepEqual(requests[2].body, bundle)
        assert.deepEqual(JSON.parse(requests[3].body.toString()), {
            track: 'internal',
            releases: [
                {
                    name: '1.0.0-dev.abc1234',
                    versionCodes: ['1796489108'],
                    status: 'completed',
                    releaseNotes,
                },
            ],
        })
    })

    // A release tag goes to every production user; a version without texts
    // is published without release notes.
    await withPlayApi({}, async (apiRoot, requests) => {
        await upload(apiRoot, {
            track: 'production',
            releaseName: '9.9.9',
            releaseNotes: readWhatsNew('9.9.9', temporary),
        })
        const trackRequest = requests[3]
        assert.equal(
            trackRequest.path,
            '/androidpublisher/v3/applications/fr.dogeo.osmgo/edits/edit-1/tracks/production'
        )
        assert.deepEqual(JSON.parse(trackRequest.body.toString()), {
            track: 'production',
            releases: [
                {
                    name: '9.9.9',
                    versionCodes: ['1796489108'],
                    status: 'completed',
                },
            ],
        })
        assert.equal(requests.at(-1).path.endsWith(':commit'), true)
    })

    // A refused commit deletes the edit and reports the Play error.
    await withPlayApi({ commitStatus: 403 }, async (apiRoot, requests) => {
        await assert.rejects(
            upload(apiRoot),
            /commit failed with 403: .*refused/
        )
        assert.equal(requests.at(-1).method, 'DELETE')
    })

    // A bundle altered in transit is never assigned to the track.
    await withPlayApi(
        { uploadedSha256: '0'.repeat(64) },
        async (apiRoot, requests) => {
            await assert.rejects(
                upload(apiRoot),
                /does not match the local file/
            )
            assert.ok(
                !requests.some(({ path: requestPath }) =>
                    requestPath.includes('/tracks/')
                )
            )
            assert.equal(requests.at(-1).method, 'DELETE')
        }
    )

    // Invalid calls stop before contacting Google Play.
    await assert.rejects(
        upload('http://127.0.0.1:9', { accessToken: '' }),
        /access token is required/
    )
    await assert.rejects(
        upload('http://127.0.0.1:9', { track: 'prod' }),
        /Unknown Google Play track "prod"/
    )
    await assert.rejects(
        upload('http://127.0.0.1:9', { releaseName: '' }),
        /release name is required/
    )
} finally {
    rmSync(temporary, { recursive: true, force: true })
}
