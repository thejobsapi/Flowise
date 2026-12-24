import { z } from 'zod/v3'
import { StructuredTool } from '@langchain/core/tools'
import { ICommonObject, INode, INodeData, INodeOptionsValue, INodeParams } from '../../../src/Interface'
import { getBaseClasses, getCredentialData, getCredentialParam } from '../../../src/utils'
import { secureFetch } from '../../../src/httpSecurity'
import { COUNTRIES, JobSearch, listCities, searchJobs } from './search'

const fetcher = (url: string, init?: { headers?: Record<string, string> }) => secureFetch(url, init) as any

const defaultName = 'search_jobs'
const defaultDescription =
    'Search open jobs from employer career sites. Input: an optional job title, a city with its state, province or region (for example "Austin, TX"), a two-letter country code (US, CA, GB, AU, DE), remote only and a result limit. Returns JSON with job titles, companies, locations and application links.'

class TheJobsAPISearch extends StructuredTool {
    static lc_name() {
        return 'TheJobsAPISearch'
    }

    name = defaultName
    description = defaultDescription
    schema = z.object({
        title: z.string().optional().describe('Job title or keywords, for example "registered nurse"'),
        city: z.string().optional().describe('City with its state, province or region, for example "Austin, TX"'),
        country: z.enum(COUNTRIES).optional().describe('Two-letter country code'),
        remote: z.boolean().optional().describe('Only remote jobs'),
        limit: z.number().int().min(1).max(25).optional().describe('Number of jobs to return')
    })

    constructor(private readonly defaults: JobSearch, private readonly apiKey?: string, name?: string, description?: string) {
        super()
        if (name) this.name = name
        if (description) this.description = description
    }

    async _call(input: JobSearch): Promise<string> {
        const search = {
            ...this.defaults,
            ...Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined && value !== ''))
        }
        return JSON.stringify(await searchJobs(fetcher, search, this.apiKey))
    }
}

class TheJobsAPI_Tools implements INode {
    label: string
    name: string
    version: number
    description: string
    type: string
    icon: string
    category: string
    baseClasses: string[]
    credential: INodeParams
    inputs: INodeParams[]

    constructor() {
        this.label = 'The Jobs API'
        this.name = 'theJobsAPI'
        this.version = 1.0
        this.type = 'TheJobsAPI'
        this.icon = 'thejobsapi.svg'
        this.category = 'Tools'
        this.description =
            'Search open jobs from employer career sites in the US, Canada, the UK, Australia and Germany. Works without a credential on 500 free US sample jobs.'
        this.credential = {
            label: 'Connect Credential',
            name: 'credential',
            type: 'credential',
            credentialNames: ['theJobsApi'],
            optional: true,
            description: 'Leave empty to try 500 free US sample jobs, refreshed daily at midnight UTC'
        }
        this.inputs = [
            {
                label: 'Default Country',
                name: 'country',
                type: 'options',
                options: [
                    { label: 'United States', name: 'US' },
                    { label: 'Canada', name: 'CA' },
                    { label: 'United Kingdom', name: 'GB' },
                    { label: 'Australia', name: 'AU' },
                    { label: 'Germany', name: 'DE' }
                ],
                default: 'US',
                description: 'The free demo covers the US. With a credential, choose a country in your plan'
            },
            {
                label: 'Default City',
                name: 'city',
                type: 'asyncOptions',
                loadMethod: 'listCities',
                optional: true,
                description: 'Used when the agent does not name a city. Type to search'
            },
            {
                label: 'Max Results',
                name: 'limit',
                type: 'number',
                default: 5,
                optional: true,
                additionalParams: true,
                description: 'Between 1 and 25'
            },
            {
                label: 'Tool Name',
                name: 'toolName',
                type: 'string',
                default: defaultName,
                optional: true,
                additionalParams: true
            },
            {
                label: 'Tool Description',
                name: 'toolDescription',
                type: 'string',
                rows: 4,
                default: defaultDescription,
                optional: true,
                additionalParams: true
            }
        ]
        this.baseClasses = [this.type, ...getBaseClasses(TheJobsAPISearch)]
    }

    //@ts-ignore
    loadMethods = {
        async listCities(nodeData: INodeData): Promise<INodeOptionsValue[]> {
            const country = (nodeData.inputs?.country as string) || 'US'
            // The list is ordered by size; the agent can still name any city.
            return (await listCities(fetcher, country)).slice(0, 5000).map((label) => ({ label, name: label }))
        }
    }

    async init(nodeData: INodeData, _: string, options: ICommonObject): Promise<any> {
        const credentialData = nodeData.credential ? await getCredentialData(nodeData.credential, options) : {}
        const apiKey = getCredentialParam('theJobsApiKey', credentialData, nodeData) as string | undefined
        const limit = Number(nodeData.inputs?.limit ?? 5)
        const defaults: JobSearch = {
            country: (nodeData.inputs?.country as string) || 'US',
            city: (nodeData.inputs?.city as string) || undefined,
            limit: Number.isFinite(limit) ? limit : 5
        }
        return new TheJobsAPISearch(defaults, apiKey, nodeData.inputs?.toolName as string, nodeData.inputs?.toolDescription as string)
    }
}

module.exports = { nodeClass: TheJobsAPI_Tools }
