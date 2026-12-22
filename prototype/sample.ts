// Two fictional 2018 versions, backed only by the licensed preview photos.
import {
    convert,
    type Branch,
    type Button2018,
    type LegacyTour,
    type Inventory,
} from '../migration/legacy.ts'
import { names, origin } from './renderer.ts'

export function legacySample(branch: Branch, owner = 'example', id = 'sundowner'): LegacyTour {
    const live = branch === 'published'
    const pin = (action: number, rotX: number, rotY: number): Button2018 => ({
        id: 0,
        buttonType: 0,
        actionType: 0,
        action,
        scale: 1,
        posX: 0,
        posY: 0,
        posZ: -2.5,
        rotX,
        rotY,
        rotZ: 0,
    })
    return {
        owner,
        id,
        branch,
        title: 'Sundowner',
        desc: 'KwaZulu-Natal',
        exitBtn: false,
        exitURL: '',
        tourData: {
            currentView: live ? 1 : 0,
            startView: 0,
            views: names.map((name, i) => ({
                id: i,
                fileName: name + '.jpg',
                format: '3DTB',
                title: i ? (live ? 'Sea Lookout' : 'Overlook') : 'Sun Deck',
                uri:
                    'https://firebasestorage.googleapis.com/v0/b/sample.invalid/o/' +
                    encodeURIComponent([owner, id, name + '.jpg'].join('/')),
                buttons: [i ? pin(0, 14.48, -114.7) : pin(1, -11, live ? 8 : 3.5)],
            })),
        },
    }
}
export function sampleVersion(branch: Branch) {
    const source = legacySample(branch)
    const inventory: Inventory = {
        bucket: 'sample.invalid',
        objects: new Map(
            names.map((name, i) => [
                'example/sundowner/' + name + '.jpg',
                {
                    width: 4096,
                    height: 2048,
                    generation: 'sample',
                    digest: 'illustration',
                    layout: 'mono',
                    heading: origin[i],
                },
            ]),
        ),
    }
    const result = convert(source, inventory)
    if (result.issues.length) throw Error('Invalid demo fixture')
    return result
}
