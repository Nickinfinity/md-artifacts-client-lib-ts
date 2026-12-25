import type { NoteBlock, NoteDraft, NoteProperties, NoteVariable } from '../contracts/note.js';
import type { EngineErrorData } from '../contracts/request-error.js';
import type { EngineModel, EngineVar } from '../engine/ops.js';
import { PROPERTY_FIELDS, type NoteHead } from './wire-shape.js';

/**
 * Translates the parts of a note that several adapters read or write. Its input is guarded.
 *
 * Pattern: Adapter
 *
 * @example
 * NoteTranslator.variable({ name: 'VK-a', defaultValue: 'hi' }); // { name: 'VK-a', value: 'hi' }
 */
export class NoteTranslator {
	/**
	 * A variable of the wire; its structured value wins over the text.
	 *
	 * @param wire - The variable.
	 * @returns The domain form.
	 * @example
	 * list.map(NoteTranslator.variable);
	 */
	static variable(wire: EngineVar): NoteVariable {
		return { name: wire.name, value: wire.value ?? wire.defaultValue };
	}

	/**
	 * The fields that only some types have. An empty one is left out.
	 *
	 * @param wire - A frontmatter or a write model.
	 * @returns The fields by name.
	 * @example
	 * NoteTranslator.properties({ extension: 'tsx', env: '' }); // { extension: 'tsx' }
	 */
	static properties(wire: Pick<NoteHead, typeof PROPERTY_FIELDS[number]>): NoteProperties {
		return Object.fromEntries(PROPERTY_FIELDS.flatMap(name => {
			const value = wire[name];
			return value === undefined || value === '' ? [] : [[name, value]];
		}));
	}

	/**
	 * An entry error; one without params gets none.
	 *
	 * @param wire - The error, if any.
	 * @returns A field to spread: `error`, or nothing.
	 * @example
	 * ({ ...NoteTranslator.error(file.error) });
	 */
	static error(wire: (Pick<EngineErrorData, 'code'> & Partial<EngineErrorData>) | undefined): { readonly error?: EngineErrorData } {
		return wire === undefined ? {} : { error: { code: wire.code, params: wire.params ?? {} } };
	}

	/**
	 * A draft as the model a write sends, without its layout. An unknown property passes: the engine
	 * refuses it. A property never replaces a field of the draft, because those are written last.
	 *
	 * @param draft - The draft.
	 * @returns The model.
	 * @example
	 * NoteTranslator.model(draft).artifactType === draft.type; // true
	 */
	static model(draft: NoteDraft): EngineModel {
		return {
			...draft.properties,
			artifactType: draft.type, title: draft.title, description: draft.description, tags: draft.tags,
			blocks: draft.blocks.map(block => NoteTranslator.modelBlock(block)),
			index: undefined, paths: undefined, layout: undefined,
		};
	}

	/**
	 * One block of the model.
	 *
	 * @param block - The block.
	 * @returns Its wire form.
	 * @example
	 * draft.blocks.map(block => this.modelBlock(block));
	 */
	private static modelBlock({ heading, description, language, code, variables }: NoteBlock): NonNullable<EngineModel['blocks']>[number] {
		return { heading, description, language, code, vars: variables.map(({ name, value }) => ({ name, value })) };
	}
}
