import { homedir } from 'node:os'
import { join } from 'node:path'
import { Library } from './store.ts'
import { application } from './http.ts'
import { seed } from './sample.ts'

process.umask(0o077)
const lib = new Library(join(homedir(), '.moonland', 'meridian'))
await seed(lib)
for (const [studio, port] of [
    [true, 4190],
    [false, 4191],
] as const) {
    application(lib, studio ? 'studio' : 'viewer').listen(port, '127.0.0.1', () => {
        console.log(
            studio ? 'Studio  http://127.0.0.1:4190' : 'Viewer  http://127.0.0.1:4191/t/local/sundowner',
        )
    })
}
