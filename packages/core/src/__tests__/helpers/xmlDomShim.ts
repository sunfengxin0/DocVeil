interface ShimAttr {
  name: string;
  localName: string;
  value: string;
  namespaceURI?: string | null;
}

type ShimNode = ShimElement | ShimText;

class ShimText {
  readonly nodeType = 3;
  parentNode: ShimElement | null = null;
  ownerDocument: ShimDocument | null = null;
  data: string;

  constructor(data: string, ownerDocument: ShimDocument | null = null) {
    this.data = data;
    this.ownerDocument = ownerDocument;
  }

  get textContent(): string {
    return this.data;
  }

  set textContent(val: string) {
    this.data = val;
  }

  get nextSibling(): ShimNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx >= 0 && idx + 1 < this.parentNode.childNodes.length
      ? this.parentNode.childNodes[idx + 1]
      : null;
  }

  cloneNode(): ShimText {
    return new ShimText(this.data, this.ownerDocument);
  }
}

class ShimElement {
  readonly nodeType = 1;
  readonly tagName: string;
  readonly localName: string;
  parentNode: ShimElement | null = null;
  ownerDocument: ShimDocument | null = null;
  childNodes: ShimNode[] = [];
  attributes: ShimAttr[] = [];

  constructor(
    tagName: string,
    attributes: ShimAttr[] = [],
    ownerDocument: ShimDocument | null = null,
  ) {
    this.tagName = tagName;
    const colonIdx = tagName.indexOf(':');
    this.localName = colonIdx >= 0 ? tagName.slice(colonIdx + 1) : tagName;
    this.attributes = attributes;
    this.ownerDocument = ownerDocument;
  }

  get nextSibling(): ShimNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx >= 0 && idx + 1 < this.parentNode.childNodes.length
      ? this.parentNode.childNodes[idx + 1]
      : null;
  }

  appendChild(node: ShimNode) {
    node.parentNode = this;
    if (!node.ownerDocument && this.ownerDocument) node.ownerDocument = this.ownerDocument;
    this.childNodes.push(node);
    return node;
  }

  insertBefore(newNode: ShimNode, refNode: ShimNode | null) {
    newNode.parentNode = this;
    if (!newNode.ownerDocument && this.ownerDocument) newNode.ownerDocument = this.ownerDocument;
    if (!refNode) {
      this.childNodes.push(newNode);
      return newNode;
    }
    const idx = this.childNodes.indexOf(refNode);
    if (idx === -1) {
      this.childNodes.push(newNode);
    } else {
      this.childNodes.splice(idx, 0, newNode);
    }
    return newNode;
  }

  removeChild(node: ShimNode) {
    const idx = this.childNodes.indexOf(node);
    if (idx !== -1) {
      this.childNodes.splice(idx, 1);
      node.parentNode = null;
    }
    return node;
  }

  cloneNode(deep = false): ShimElement {
    const clonedAttrs = this.attributes.map((a) => ({ ...a }));
    const copy = new ShimElement(this.tagName, clonedAttrs, this.ownerDocument);
    if (deep) {
      for (const child of this.childNodes) {
        copy.appendChild(child.cloneNode(true));
      }
    }
    return copy;
  }

  get textContent(): string {
    let out = '';
    for (const child of this.childNodes) {
      out += child.textContent;
    }
    return out;
  }

  set textContent(val: string | null) {
    this.childNodes = [];
    if (val !== null && val.length > 0) {
      this.appendChild(new ShimText(val, this.ownerDocument));
    }
  }

  getElementsByTagName(name: string): ShimElement[] {
    const out: ShimElement[] = [];
    const walk = (el: ShimElement) => {
      for (const child of el.childNodes) {
        if (child.nodeType === 1) {
          const childEl = child as ShimElement;
          if (name === '*' || childEl.tagName === name || childEl.localName === name) {
            out.push(childEl);
          }
          walk(childEl);
        }
      }
    };
    walk(this);
    return out;
  }

  setAttributeNS(_ns: string | null, qualifiedName: string, value: string) {
    const colonIdx = qualifiedName.indexOf(':');
    const local = colonIdx >= 0 ? qualifiedName.slice(colonIdx + 1) : qualifiedName;
    const existing = this.attributes.find(
      (a) => a.name === qualifiedName || a.localName === local,
    );
    if (existing) {
      existing.name = qualifiedName;
      existing.value = value;
    } else {
      this.attributes.push({ name: qualifiedName, localName: local, value });
    }
  }
}

class ShimDocument {
  documentElement: ShimElement | null = null;
  xmlDeclaration = '';

  createElementNS(_ns: string | null, qualifiedName: string): ShimElement {
    return new ShimElement(qualifiedName, [], this);
  }

  getElementsByTagName(name: string): ShimElement[] {
    if (!this.documentElement) return [];
    const out: ShimElement[] = [];
    if (
      name === '*' ||
      this.documentElement.tagName === name ||
      this.documentElement.localName === name
    ) {
      out.push(this.documentElement);
    }
    out.push(...this.documentElement.getElementsByTagName(name));
    return out;
  }
}

function unescapeXml(str: string): string {
  return str.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, (_, entity: string) => {
    switch (entity) {
      case 'lt':
        return '<';
      case 'gt':
        return '>';
      case 'amp':
        return '&';
      case 'quot':
        return '"';
      case 'apos':
        return "'";
      default:
        if (entity.startsWith('#x')) {
          return String.fromCodePoint(parseInt(entity.slice(2), 16));
        }
        return String.fromCodePoint(parseInt(entity.slice(1), 10));
    }
  });
}

function escapeXmlText(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeXmlAttr(str: string): string {
  return escapeXmlText(str).replace(/"/g, '&quot;');
}

function makeErrorDocument(message: string): ShimDocument {
  const doc = new ShimDocument();
  const root = new ShimElement('parsererror', [], doc);
  root.appendChild(new ShimText(message, doc));
  doc.documentElement = root;
  return doc;
}

function parseAttributes(attrRaw: string): ShimAttr[] {
  const attrs: ShimAttr[] = [];
  const attrRegex = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = attrRegex.exec(attrRaw)) !== null) {
    const name = m[1];
    const colonIdx = name.indexOf(':');
    const localName = colonIdx >= 0 ? name.slice(colonIdx + 1) : name;
    attrs.push({
      name,
      localName,
      value: unescapeXml(m[2] ?? m[3] ?? ''),
    });
  }
  return attrs;
}

class ShimDOMParser {
  parseFromString(xmlStr: string, _mimeType: string): ShimDocument {
    const doc = new ShimDocument();
    let input = xmlStr.trim();
    if (!input) return makeErrorDocument('Empty XML document');

    const declMatch = input.match(/^<\?xml[^?]*\?>\s*/i);
    if (declMatch) {
      doc.xmlDeclaration = declMatch[0].trim();
      input = input.slice(declMatch[0].length);
    }

    const stack: ShimElement[] = [];
    let pos = 0;

    while (pos < input.length) {
      const lt = input.indexOf('<', pos);
      if (lt === -1) {
        const trailing = input.slice(pos).trim();
        if (trailing) {
          return makeErrorDocument('Unexpected trailing text outside root');
        }
        break;
      }

      if (lt > pos) {
        const textChunk = unescapeXml(input.slice(pos, lt));
        if (stack.length > 0) {
          stack[stack.length - 1].appendChild(new ShimText(textChunk, doc));
        } else if (textChunk.trim()) {
          return makeErrorDocument('Unexpected text outside root element');
        }
      }

      if (input.startsWith('<!--', lt)) {
        const endComment = input.indexOf('-->', lt + 4);
        if (endComment === -1) return makeErrorDocument('Unterminated XML comment');
        pos = endComment + 3;
        continue;
      }

      if (input.startsWith('<?', lt)) {
        const endPi = input.indexOf('?>', lt + 2);
        if (endPi === -1) return makeErrorDocument('Unterminated processing instruction');
        pos = endPi + 2;
        continue;
      }

      if (input.startsWith('<![CDATA[', lt)) {
        const endCdata = input.indexOf(']]>', lt + 9);
        if (endCdata === -1) return makeErrorDocument('Unterminated CDATA');
        if (stack.length > 0) {
          stack[stack.length - 1].appendChild(new ShimText(input.slice(lt + 9, endCdata), doc));
        }
        pos = endCdata + 3;
        continue;
      }

      const gt = input.indexOf('>', lt + 1);
      if (gt === -1) return makeErrorDocument('Unclosed XML tag');

      const tagBody = input.slice(lt + 1, gt).trim();
      if (!tagBody) return makeErrorDocument('Empty XML tag');

      if (tagBody.startsWith('/')) {
        const closeName = tagBody.slice(1).trim();
        const top = stack.pop();
        if (!top || top.tagName !== closeName) {
          return makeErrorDocument(`Mismatched closing tag </${closeName}>`);
        }
      } else {
        const selfClosing = tagBody.endsWith('/');
        const inner = selfClosing ? tagBody.slice(0, -1).trim() : tagBody;
        const spaceIdx = inner.search(/\s/);
        const tagName = spaceIdx === -1 ? inner : inner.slice(0, spaceIdx);
        const attrRaw = spaceIdx === -1 ? '' : inner.slice(spaceIdx + 1);

        if (!tagName || tagName.includes('<')) {
          return makeErrorDocument('Invalid XML tag name');
        }

        const el = new ShimElement(tagName, parseAttributes(attrRaw), doc);
        if (stack.length > 0) {
          stack[stack.length - 1].appendChild(el);
        } else {
          if (doc.documentElement) {
            return makeErrorDocument('Multiple root elements');
          }
          doc.documentElement = el;
        }

        if (!selfClosing) {
          stack.push(el);
        }
      }

      pos = gt + 1;
    }

    if (stack.length > 0 || !doc.documentElement) {
      return makeErrorDocument('Unclosed XML elements');
    }

    return doc;
  }
}

class ShimXMLSerializer {
  serializeToString(doc: ShimDocument): string {
    const serializeEl = (el: ShimElement): string => {
      const attrs = el.attributes
        .map((a) => ` ${a.name}="${escapeXmlAttr(a.value)}"`)
        .join('');
      if (el.childNodes.length === 0) {
        return `<${el.tagName}${attrs}/>`;
      }
      const inner = el.childNodes
        .map((c) =>
          c.nodeType === 3 ? escapeXmlText((c as ShimText).data) : serializeEl(c as ShimElement),
        )
        .join('');
      return `<${el.tagName}${attrs}>${inner}</${el.tagName}>`;
    };

    const body = doc.documentElement ? serializeEl(doc.documentElement) : '';
    return doc.xmlDeclaration ? `${doc.xmlDeclaration}\n${body}` : body;
  }
}

const origDOMParser = globalThis.DOMParser;
const origXMLSerializer = globalThis.XMLSerializer;

export function installXmlDomShim() {
  (globalThis as unknown as { DOMParser: unknown }).DOMParser = ShimDOMParser;
  (globalThis as unknown as { XMLSerializer: unknown }).XMLSerializer = ShimXMLSerializer;
}

export function uninstallXmlDomShim() {
  (globalThis as unknown as { DOMParser: unknown }).DOMParser = origDOMParser;
  (globalThis as unknown as { XMLSerializer: unknown }).XMLSerializer = origXMLSerializer;
}
