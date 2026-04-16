import { StyleInfo } from "./style_models";

export class NodeInfo {
    isDiscarded = false;

    constructor({ referenceNode }) {
        // node from this.config.reference
        this.referenceNode = referenceNode;
    }
}

export class Analysis {
    parsingConstraints = {};
    ancestorConstraints = {};
    descendantConstraints = {};
    facts = {};

    constructor(options = {}) {
        options.parsingConstraints ??= {
            canMerge: false,
            canParentMerge: false,
        };
        this.merge(options);
    }

    merge(analysis) {
        Object.assign(this.parsingConstraints, analysis.parsingConstraints ?? {});
        Object.assign(this.ancestorConstraints, analysis.ancestorConstraints ?? {});
        Object.assign(this.descendantConstraints, analysis.descendantConstraints ?? {});
        Object.assign(this.facts, analysis.facts ?? {});
        return this;
    }
}

export class NodeAnalysis {
    nodeInfos = new Set();
    analysis = new Analysis();
    childrenAnalysis = new Set();

    constructor({ identity, nodeInfo, parent, analysis = {} } = {}) {
        this.identity = identity;
        this.setParent(parent);
        this.nodeInfos.add(nodeInfo);
        this.analysis.merge(analysis);
    }

    setParent(parent) {
        if (!parent) {
            return;
        }
        this.parent = parent;
        // Always append in the parent children set, even if already present.
        parent.childrenAnalysis.delete(this);
        parent.childrenAnalysis.add(this);
    }

    firstChild() {
        this.children().next().value;
    }

    children() {
        this.childrenAnalysis.values();
    }
}

class Identity {
    pluginIds = new Set();

    /**
     * Can be overridden to define how 2 identities should be merged together
     */
    merge(originalIdentity) {
        return originalIdentity;
    }
}

/**
 * TODO EGGMAIL: implement API so that plugins can modify/define characteristics?
 * Objective of identity is to provide an API for a LayoutModel to get the required arguments
 * for that layoutModel.
 * => identity is closely related to a node, either text or element
 */
export class ElementIdentity extends Identity {
    tag;
    styleInfo = new StyleInfo();
    attributes = {};
    classNames = new Set();

    constructor(options) {
        options ??= {};
        super(options);
        this.tag = options.tag;
        this.setAttributes(options);
    }

    /**
     * TODO EGGMAIL: evaluate if we really need the following here
     * (maybe it's enough to store nodeInfo)
     */
    merge(originalIdentity) {
        originalIdentity.setAttributes(this);
        originalIdentity.tag = this.tag;
        return originalIdentity;
    }

    setAttributes({ attributes = {}, classNames = "", style = {} } = {}) {
        Object.assign(this.attributes, attributes);
        if (typeof classNames === "string") {
            classNames = classNames.split(" ").filter(Boolean);
        }
        this.classNames = this.classNames.union(new Set(classNames));
        this.styleInfo.merge(StyleInfo.from(style), this.styleInfo.maxSequence);
    }

    get style() {
        return this.styleInfo;
    }
}

export class TextIdentity extends Identity {
    content;

    constructor({ content } = {}) {
        super(...arguments);
        // TODO EGGMAIL: same consideration as ElementIdentity: do we really
        // need node details? We could just get it from the actual node later.
        this.content = content;
    }
}
