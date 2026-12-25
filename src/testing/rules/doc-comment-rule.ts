import * as ts from 'typescript';
import type { RuleViolation, SourceRule } from './source-rule.js';
import type { SourceUnit } from './source-unit.js';

/** A doc line that names the pattern, which is no description. */
const PATTERN_LINE = /^(?:Pattern:|Value Object\b|DTO\b)/;

/**
 * One declaration that needs a doc comment.
 *
 * Pattern: DTO
 *
 * @example
 * const found: Declaration = { node, name: 'Facade' };
 */
interface Declaration {
	/** What `docOf` is asked about, and where the violation is reported. */
	readonly node: ts.Node;
	/** How the violation calls it. */
	readonly name: string;
	/** The function it declares or holds; absent for a class or an interface. */
	readonly fn?: ts.SignatureDeclaration;
}

/**
 * Every function, method, accessor, constructor, class, interface, and every variable or field
 * that holds a function has a doc comment with a description, an `@example`, a `@param` per
 * parameter and, when a value comes back, a `@returns`. A class member of a class that extends or
 * implements may say `@inheritdoc` instead. The `Pattern:` line is `PatternDocRule`'s.
 * Start a `@returns` text with a word: TypeScript reads a leading `{…}`, `{@link X}` too, as a type.
 *
 * Pattern: Specification (concrete)
 *
 * @example
 * new DocCommentRule().check(new SourceUnit('core/a.ts', 'function f() {}')); // `f: doc`
 */
export class DocCommentRule implements SourceRule {
	readonly name = 'doc-comment';

	/**
	 * Checks one file.
	 *
	 * @param unit - The file to check.
	 * @returns One entry per missing part, `<name>: <part>`.
	 * @example
	 * rule.check(new SourceUnit('core/a.ts', 'class A {}')); // `A: doc`
	 */
	check(unit: SourceUnit): readonly RuleViolation[] {
		return [...unit.nodes()].flatMap(node => {
			const found = this.declaration(unit, node);
			return found ? this.missing(unit, found).map(part => ({
				rule: this.name,
				path: unit.path,
				line: unit.lineOf(found.node),
				subject: `${found.name}: ${part}`,
			})) : [];
		});
	}

	/**
	 * Says whether a node needs a doc comment of its own.
	 *
	 * @param unit - The file that holds it.
	 * @param node - Any node of the tree.
	 * @returns The declaration, or `undefined` when the node needs none.
	 * @example
	 * // type T = { m(): void }  → undefined for `m`
	 * this.declaration(unit, node);
	 */
	private declaration(unit: SourceUnit, node: ts.Node): Declaration | undefined {
		if (ts.isClassLike(node) || ts.isInterfaceDeclaration(node)) {
			return { node, name: node.name?.text ?? '(anonymous)' };
		}
		if (ts.isFunctionDeclaration(node)) {
			return { node, name: node.name?.text ?? '(anonymous)', fn: node };
		}
		if (ts.isConstructorDeclaration(node)) {
			return { node, name: 'constructor', fn: node };
		}
		if (ts.isMethodDeclaration(node) || ts.isMethodSignature(node) || ts.isAccessor(node)) {
			const owned = ts.isClassLike(node.parent) || ts.isInterfaceDeclaration(node.parent);
			return owned ? { node, name: node.name.getText(unit.ast), fn: node } : undefined;
		}
		return this.holder(unit, node);
	}

	/**
	 * Reads a variable or a field that holds a function, wrapped or not.
	 *
	 * @param unit - The file that holds it.
	 * @param node - Any node of the tree.
	 * @returns The declaration, or `undefined` when the node holds no function.
	 * @example
	 * // const f = (() => 1) as X  → `f`
	 * this.holder(unit, node);
	 */
	private holder(unit: SourceUnit, node: ts.Node): Declaration | undefined {
		if (!(ts.isVariableDeclaration(node) || ts.isPropertyDeclaration(node)) || !node.initializer) {
			return undefined;
		}
		const fn = unit.unwrap(node.initializer);
		return ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)
			? { node, name: node.name.getText(unit.ast), fn }
			: undefined;
	}

	/**
	 * Lists what a declaration's doc comment lacks.
	 *
	 * @param unit - The file that holds it.
	 * @param declaration - What needs the comment.
	 * @returns `doc` alone without a comment, else one entry per missing part.
	 * @example
	 * this.missing(unit, { node, name: 'f', fn }); // ['@returns', '@example']
	 */
	private missing(unit: SourceUnit, { node, fn }: Declaration): string[] {
		const doc = unit.docOf(node);
		if (!doc) {
			return ['doc'];
		}
		const tags = doc.tags ?? [];
		if (this.inherits(node) && tags.some(tag => tag.tagName.text.toLowerCase() === 'inheritdoc')) {
			return [];
		}
		const parts = this.describes(doc) ? [] : ['description'];
		if (fn) {
			parts.push(...this.untagged(fn, tags));
			if (this.returnsValue(fn) && !tags.some(tag => ts.isJSDocReturnTag(tag) && this.hasText(tag))) {
				parts.push('@returns');
			}
		}
		if (!tags.some(tag => tag.tagName.text === 'example' && this.hasText(tag))) {
			parts.push('@example');
		}
		return parts;
	}

	/**
	 * Says whether a declaration has a member above it to take its doc comment from.
	 *
	 * @param node - A declaration.
	 * @returns `true` for a public or protected instance member of a class with a heritage clause.
	 * @example
	 * // class A implements I { m() {} }  → true for `m`
	 * this.inherits(node);
	 */
	private inherits(node: ts.Node): boolean {
		if (!ts.isClassElement(node) || ts.isConstructorDeclaration(node) || !ts.isClassLike(node.parent)) {
			return false;
		}
		const hidden = ts.getCombinedModifierFlags(node) & (ts.ModifierFlags.Private | ts.ModifierFlags.Static);
		const secret = node.name !== undefined && ts.isPrivateIdentifier(node.name);
		return !hidden && !secret && node.parent.heritageClauses !== undefined;
	}

	/**
	 * Says whether a comment has text of its own, the pattern line aside.
	 *
	 * @param doc - The doc comment.
	 * @returns `false` when nothing but pattern lines precedes the tags.
	 * @example
	 * // /** DTO *\/  → false
	 * this.describes(doc);
	 */
	private describes(doc: ts.JSDoc): boolean {
		const text = ts.getTextOfJSDocComment(doc.comment) ?? '';
		return text.split('\n').some(line => line.trim() !== '' && !PATTERN_LINE.test(line.trim()));
	}

	/**
	 * Says whether a tag says anything.
	 *
	 * @param tag - A tag of a doc comment.
	 * @returns `true` when text follows it.
	 * @example
	 * // @example f();  → true
	 * this.hasText(tag);
	 */
	private hasText(tag: ts.JSDocTag): boolean {
		return (ts.getTextOfJSDocComment(tag.comment) ?? '').trim() !== '';
	}

	/**
	 * Lists the parameters without a `@param`. A destructured one has no name, so it takes any tag
	 * that names no other parameter.
	 *
	 * @param fn - The function.
	 * @param tags - The tags of its doc comment.
	 * @returns `@param <name>`, or `@param <position>` from 1 for a destructured one.
	 * @example
	 * this.untagged(fn, tags); // ['@param a']
	 */
	private untagged(fn: ts.SignatureDeclaration, tags: readonly ts.JSDocTag[]): string[] {
		// `this` is a type annotation, not an argument.
		const params = fn.parameters.map(param => param.name)
			.filter(name => !(ts.isIdentifier(name) && name.text === 'this'));
		const named = new Set(params.filter(ts.isIdentifier).map(name => name.text));
		const tagged = tags.filter(ts.isJSDocParameterTag).map(tag => tag.name).filter(ts.isIdentifier).map(name => name.text);
		let spare = tagged.filter(name => !named.has(name)).length;
		return params.flatMap((name, index) => {
			if (ts.isIdentifier(name)) {
				return tagged.includes(name.text) ? [] : [`@param ${name.text}`];
			}
			return spare-- > 0 ? [] : [`@param ${index + 1}`];
		});
	}

	/**
	 * Says whether a function gives a value back. Without a return type it is taken to.
	 *
	 * @param fn - The function.
	 * @returns `false` for a constructor, a setter and a return type that carries nothing.
	 * @example
	 * // function f(): Promise<void>  → false
	 * this.returnsValue(fn);
	 */
	private returnsValue(fn: ts.SignatureDeclaration): boolean {
		if (ts.isConstructorDeclaration(fn) || ts.isSetAccessorDeclaration(fn)) {
			return false;
		}
		return !fn.type || !this.isEmpty(fn.type);
	}

	/**
	 * Says whether a return type carries nothing.
	 *
	 * @param type - The annotation.
	 * @returns `true` for `void`, `never`, `undefined`, a `Promise` of these and `asserts …`.
	 * @example
	 * // Promise<never>  → true
	 * this.isEmpty(type);
	 */
	private isEmpty(type: ts.TypeNode): boolean {
		if (ts.isTypePredicateNode(type)) {
			return type.assertsModifier !== undefined;
		}
		if (ts.isTypeReferenceNode(type)) {
			const [inner] = type.typeArguments ?? [];
			return inner !== undefined && ts.isIdentifier(type.typeName) && type.typeName.text === 'Promise' && this.isEmpty(inner);
		}
		return type.kind === ts.SyntaxKind.VoidKeyword || type.kind === ts.SyntaxKind.NeverKeyword
			|| type.kind === ts.SyntaxKind.UndefinedKeyword;
	}
}
