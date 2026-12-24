// Plain search logic for The Jobs API node, kept free of Flowise imports so it can be tested on its own.
// Without an API key it reads the free demo: 500 US jobs from /v1/demo/jobs, refreshed at midnight UTC, no credits.
// With a key it uses /v1/jobs under the account's plan; a plan or key error is thrown, never answered with sample jobs.

export const API_BASE = 'https://api.thejobsapi.com/v1'
export const COUNTRIES = ['US', 'CA', 'GB', 'AU', 'DE'] as const

export interface JobSearch {
    title?: string
    city?: string
    country?: string
    remote?: boolean
    limit?: number
}

interface ApiJob {
    id: number | string
    title: string
    organization: string
    country: string
    locations?: { label?: string; city?: string | null; state?: string | null }[]
    remote?: boolean
    url: string
    apply_url?: string | null
    posted_at?: string | null
    description_text?: string | null
}

type Fetch = (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<any> }>

const reasons: Record<number, string> = {
    400: 'Check the title, city and country.',
    401: 'The Jobs API key is invalid or revoked.',
    402: 'The Jobs API plan has no remaining usage.',
    403: 'The Jobs API plan does not include this country.',
    429: 'The Jobs API rate limit was reached. Try again shortly.'
}

async function page(fetcher: Fetch, path: string, query: Record<string, string>, apiKey?: string) {
    const url = `${API_BASE}/${path}?${new URLSearchParams(query)}`
    const res = await fetcher(url, { headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {} })
    if (!res.ok) throw new Error(reasons[res.status] ?? `The Jobs API returned ${res.status}`)
    return res.json() as Promise<{ jobs: ApiJob[]; next_cursor?: string | null; sample?: { refreshed_at?: string } }>
}

const summary = (job: ApiJob) => ({
    id: String(job.id),
    title: job.title,
    company: job.organization,
    location: (job.locations ?? [])
        .map((place) => place.label)
        .filter(Boolean)
        .join(' · '),
    remote: job.remote === true,
    url: job.apply_url || job.url,
    posted_at: job.posted_at ?? null,
    description: (job.description_text ?? '').slice(0, 600)
})

export async function searchJobs(fetcher: Fetch, search: JobSearch, apiKey?: string) {
    const key = apiKey?.trim()
    const limit = Math.min(Math.max(Math.trunc(search.limit ?? 5), 1), 25)
    const country = (search.country || 'US').toUpperCase()
    if (!(COUNTRIES as readonly string[]).includes(country)) throw new Error('Choose US, CA, GB, AU or DE.')
    if (!key && country !== 'US') throw new Error('The free demo covers US jobs only. Add The Jobs API credential for other countries.')
    const city = (search.city ?? '').trim()
    const query: Record<string, string> = {}
    if (search.title?.trim()) query.title = search.title.trim()
    if (search.remote) query.remote = 'true'
    const hits = new Map<string, ApiJob>()

    if (key) {
        if (city) query.city = city
        // Sparse pages can carry a cursor without matches: read at most three pages per call.
        for (let i = 0; i < 3 && hits.size < limit; i++) {
            const result = await page(
                fetcher,
                'jobs',
                {
                    ...query,
                    country,
                    limit: String(limit - hits.size),
                    derived: 'false',
                    source_fields: 'false',
                    description: 'text'
                },
                key
            )
            for (const job of result.jobs) hits.set(String(job.id), job)
            if (!result.next_cursor) break
            query.cursor = result.next_cursor
        }
        return { sample: false, jobs: [...hits.values()].slice(0, limit).map(summary) }
    }

    const [name, state, ...extra] = city.split(',').map((part) => part.trim().toUpperCase())
    if (extra.length || (state && !/^[A-Z]{2}$/.test(state)) || (city && !name)) {
        throw new Error('Give a city with its two-letter state code, such as Austin, TX.')
    }
    if (state) query.state = state
    let refreshed: string | undefined
    // The demo has 500 jobs: five pages of 100 cover it.
    for (let i = 0; i < 5 && hits.size < limit; i++) {
        const result = await page(fetcher, 'demo/jobs', { ...query, limit: String(city ? 100 : limit) })
        if (refreshed && result.sample?.refreshed_at !== refreshed) throw new Error('The demo refreshed during this search. Please retry.')
        refreshed = result.sample?.refreshed_at
        for (const job of result.jobs) {
            if (name && !job.locations?.some((loc) => loc.city?.toUpperCase() === name && (!state || loc.state?.toUpperCase() === state)))
                continue
            if (hits.size < limit) hits.set(String(job.id), job)
        }
        if (!result.next_cursor) break
        query.cursor = result.next_cursor
    }
    return { sample: true, jobs: [...hits.values()].map(summary) }
}

export async function listCities(fetcher: Fetch, country: string) {
    const code = (COUNTRIES as readonly string[]).includes(country) ? country : 'US'
    const res = await fetcher(`https://thejobsapi.com/integration-cities/${code}.json`)
    if (!res.ok) throw new Error(`City list returned ${res.status}`)
    return ((await res.json()) as { places: string[] }).places
}
