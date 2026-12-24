import { INodeParams, INodeCredential } from '../src/Interface'

class TheJobsApi implements INodeCredential {
    label: string
    name: string
    version: number
    description: string
    inputs: INodeParams[]

    constructor() {
        this.label = 'The Jobs API'
        this.name = 'theJobsApi'
        this.version = 1.0
        this.description =
            'Get an API key from <a target="_blank" href="https://thejobsapi.com/dashboard/keys">your The Jobs API dashboard</a>. Searches share your plan allowance.'
        this.inputs = [
            {
                label: 'API Key',
                name: 'theJobsApiKey',
                type: 'password'
            }
        ]
    }
}

module.exports = { credClass: TheJobsApi }
