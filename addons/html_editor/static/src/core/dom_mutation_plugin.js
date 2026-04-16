import { Plugin } from "../plugin";
import { trackOccurrences, trackOccurrencesPair } from "@html_editor/utils/tracking";
import { treeToNodes, nodeToTree } from "@html_editor/utils/dom_info";
import { childNodes, getCommonAncestor } from "@html_editor/utils/dom_traversal";
import { omit, pick } from "@web/core/utils/objects";
import { toggleClass } from "@html_editor/utils/dom";
import { withSequence } from "@html_editor/utils/resource";

const OBSERVER_OPTIONS = {
    childList: true,
    subtree: true,
    attributes: true,
    attributeOldValue: true,
    characterData: true,
    characterDataOldValue: true,
};

/**
 * DOM
 */
/**
 * @typedef { import("./dom_reference_plugin").NodeId } NodeId
 * @typedef { import("./dom_reference_plugin").Tree } Tree
 * @typedef { import("./dom_reference_plugin").SerializedNode } SerializedNode
 */

/**
 * COMMITS
 */
/**
 * @typedef { import("./history_plugin").EditorCommit } EditorCommit
 * @typedef { import("./history_plugin").EditorCommitType } EditorCommitType
 * @typedef { import("./history_plugin").EditorCommitId } EditorCommitId
 * @typedef { import("./history_plugin").EditorCommitData } EditorCommitData
 *
 * @typedef { Object } DomMutationCommitData
 * @property { SerializedMutation[] } mutations      // the mutations to apply/revert
 */

/**
 * MUTATIONS
 */
/**
 * @typedef { "attributes" | "characterData" | "childList" } NativeMutationType
 */
/**
 * Native Mutations
 * ----------------
 *
 * Narrowed typing for the native `MutationRecord` type, to differentiate between
 * each mutation type, omitting all properties that are always `null` for the
 * given type of mutation.
 *
 * @template { NativeMutationType } [T=NativeMutationType]
 * @typedef { Extract<|
 *    (Pick<MutationRecord, "target" | "attributeName" | "attributeNamespace" | "oldValue"> & { type: "attributes" })
 *  | (Pick<MutationRecord, "target" | "oldValue"> & { type: "characterData" })
 *  | (Pick<MutationRecord, "target" | "addedNodes" | "removedNodes" | "previousSibling" | "nextSibling"> & { type: "childList" }),
 * { type: T }
 * > } NativeMutation
 */
/**
 * @typedef { Exclude<NativeMutationType, "childList"> | "classList" | "add" | "remove" } EditorMutationType
 */
/**
 * Editor Mutations
 * ----------------
 *
 * Expanded mutation object, with extra information that is helpful for our
 * purposes in the editor.
 *
 * @template { EditorMutationType } [T=EditorMutationType]
 * @typedef { Extract<|
 *    (NativeMutation<"attributes"> | { value: string })
 *  | (Omit<NativeMutation<"attributes">, "attributeName" | "attributeNamespace" | "type"> & { type: "classList", className: string, value: boolean })
 *  | (NativeMutation<"characterData"> | { value: string })
 *  | (Pick<NativeMutation<"childList">, "previousSibling" | "nextSibling"> | { tree: Tree, parent: Node } & { type: "add" })
 *  | (Pick<NativeMutation<"childList">, "previousSibling" | "nextSibling"> | { tree: Tree, parent: Node } & { type: "remove" }),
 * { type: T }
 * > } EditorMutation
 */
/**
 * Serialized Mutations
 * --------------------
 *
 * Serialized version of `EditorMutation`s for safely passing around the editor
 * without losing references and to allow as JSON payload.
 *
 * @template { EditorMutationType } [T=EditorMutationType]
 * @typedef { Extract<|
 *     (Omit<EditorMutation<"attributes">, "target"> & { nodeId: NodeId })
 *   | (Omit<EditorMutation<"classList">, "target"> & { nodeId: NodeId })
 *   | (Omit<EditorMutation<"characterData">, "target"> & { nodeId: NodeId })
 *   | (Omit<EditorMutation<"classList">, "target"> & { nodeId: NodeId })
 *   | (Omit<EditorMutation<"add">, "target" | "previousSibling" | "nextSibling" | "tree" | "parent"> & { nodeId: NodeId, previousNodeId: NodeId, nextNodeId: NodeId, serializedNode: SerializedNode, parentNodeId: NodeId })
 *   | (Omit<EditorMutation<"remove">, "target" | "previousSibling" | "nextSibling" | "tree" | "parent"> & { nodeId: NodeId, previousNodeId: NodeId, nextNodeId: NodeId, serializedNode: SerializedNode, parentNodeId: NodeId }),
 *   { type: T }
 * > } SerializedMutation
 */

/**
 * @typedef { Object } PreviewableOperation
 * @property { Function } commit
 * @property { Function } preview
 * @property { Function } revert
 */
/**
 * @typedef { WeakMap<NativeMutation<"childList">, { added: Tree[], removed: Tree[] }> } ChildListToTreesMap
 */

/**
 * @typedef { Object } DomMutationShared
 * @property { DomMutationPlugin['stage'] } stage
 * @property { DomMutationPlugin['ignore'] } ignore
 * @property { DomMutationPlugin['hasStagedMutations'] } hasStagedMutations
 * @property { DomMutationPlugin['stageCustomMutation'] } stageCustomMutation
 * @property { DomMutationPlugin['applyCustomMutation'] } applyCustomMutation
 * @property { DomMutationPlugin['getClassChanges'] } getClassChanges
 */

/**
 * @typedef { ((
 *    mutation: SerializedMutation<"attributes">,
 *    options: { ensureNewMutations: boolean, wasReversed: boolean }
 *  ) => arg)[] } attribute_change_processors
 * @typedef {((node: Node, attributeName: string, attributeValue: string) => boolean)[]} set_attribute_overrides
 * @typedef { ((root: HTMLElement) => void)[] } on_content_updated_handlers
 * @typedef { ((record: SerializedMutation[]) => void)[] } on_attribute_changed_handlers
 * @typedef { ((record: SerializedMutation[], currentOperation: EditorCommitType) => void)[] } on_new_records_handled_handlers
 * @typedef { ((node: Node, childTreesToSerialize: Tree[]) => Tree[])[] } serializable_descendants_processors
 * @typedef { ((isRevision: boolean) => void)[] } on_normalized_pending_mutations_handlers
 * @typedef { ((records: NativeMutation[]) => void)[] } on_will_filter_mutation_record_handlers
 * @typedef { ((record: NativeMutation) => boolean | undefined)[] } is_mutation_savable_predicates
 * @typedef { ((record: EditorMutation<"classList">) => boolean | undefined)[] } is_classlist_mutation_savable_predicates
 */
export class DomMutationPlugin extends Plugin {
    static id = "domMutation";
    static dependencies = ["domReference", "sanitize"];
    static shared = [
        "stage",
        "ignore",
        "hasStagedMutations",
        "stageCustomMutation",
        "applyCustomMutation",
        "getClassChanges",
    ];
    /** @type {import("plugins").EditorResources} */
    resources = {
        history_data_keys: ["mutations"],

        // Handlers
        // --------

        // Start/refresh
        on_editor_started_handlers: withSequence(9, this.observe.bind(this)),
        on_history_cleaned_handlers: this.clean.bind(this),
        on_current_history_data_reset_handlers: () => {
            this.mutations = [];
        },

        // Remote
        on_history_will_apply_remote_handlers: () => {
            /** Applying remote changes to the history (resetting from commits
            or adding a remote commit) shouldn't produce new mutations or
            affect the `oldValue` state. We will restore the observer
            afterwards, via { @see on_history_applied_remote_handlers }. */
            this.disconnect();
        },
        on_history_applied_remote_handlers: () => {
            /** @see on_history_will_apply_remote_handlers */
            this.observe();
        },

        // Apply / Revert
        on_apply_commit_handlers: (commit, { ensureNewMutations = false } = {}) => {
            if (commit.data.mutations) {
                this.applyMutations(commit.data.mutations, { ensureNewMutations });
                // TODO AGE: check why reverting a commit involves also setting
                // its serialized focus and selection, and updating the state,
                // while _applying_ a commit doesn't. Couldn't we make this more
                // coherent?
            }
        },
        on_revert_commit_handlers: (commit, { ensureNewMutations = false } = {}) => {
            if (commit.data.mutations) {
                this.revertMutations(commit.data.mutations, { ensureNewMutations });
            }
        },
        on_history_discard_handlers: () => {
            this.flush();
            this.revertMutations([...this.mutations]);
            this.observer.takeRecords();
            this.mutations = [];
        },

        // Preview
        on_commit_restored_handlers: () => {
            // Process and stage mutations so that the attribute comparison for
            // the state change is done with the intermediate attribute value
            // and not with the final value in the DOM after all commits were
            // reverted then applied again.
            this.flush({ silent: true });
        },
        on_irreversible_commit_applied_handlers: () => {
            this.flush({ silent: true });
        },
        on_savepoint_restored_handlers: withSequence(0, (savePoint) => {
            // Apply draft mutations to recover the same mutations state as before.
            this.applyMutations(savePoint.data.mutations, { ensureNewMutations: true });
            this.flush();
            this.dispatchContentUpdated();
        }),

        on_history_unstashed_handlers: (stashedData) => {
            if (stashedData.mutations && !this.isObserving) {
                // Make sure the unstashed mutations are recorded.
                this.stage(stashedData.mutations);
            }
        },
        on_prepare_drag_handlers: this.disableHasStagedMutationsWarning.bind(this),

        // Processors
        // ----------

        pending_commit_data_processors: withSequence(0, (data) => this.processPendingData(data)),
        snapshot_commit_data_processors: (data) => {
            data.mutations = childNodes(this.editable)
                .filter((node) => this.dependencies.domReference.hasNode(node))
                .map((node) => ({
                    type: "add",
                    parentNodeId: "root",
                    nodeId: this.dependencies.domReference.getNodeId(node),
                    serializedNode: this.dependencies.domReference.serializeTree(nodeToTree(node)),
                    nextNodeId: null,
                }));
            return data;
        },
        save_point_data_processors: (data) => {
            this.flush();
            return { ...data, mutations: [...this.mutations] };
        },

        // Predicates
        // ----------

        has_commit_changes_predicates: (commit) => {
            if ("mutations" in commit.data) {
                return !!commit.data.mutations.length;
            }
        },

        // Providers
        // ---------

        commit_root_providers: (commit) =>
            this.getMutationsRoot(commit.data.mutations || []) || this.editable,
    };

    setup() {
        /** @type { SerializedMutation[] } */
        this.mutations = [];
        this.mutationFilteredClasses = new Set(this.getResource("system_classes"));
        this.mutationFilteredAttributes = new Set(this.getResource("system_attributes"));
        this.observer = new MutationObserver((records) => this.processAndStage(records));
        this.ignoreMutationsIds = new Set();
        this._cleanups.push(() => {
            this.observer.disconnect();
            this.isObserverConnected = false;
        });
        this.clean();
    }

    clean() {
        if (this.oldValueManager) {
            this.oldValueManager.reset();
        } else {
            this.oldValueManager = new OldValueManager();
        }
    }

    /**
     * Add the given serialized mutation(s) to `this.mutations`, which will
     * be used in the next commit.
     *
     * @param { SerializedMutation | SerializedMutation[] } mutations
     */
    stage(mutations) {
        mutations = Array.isArray(mutations) ? mutations : [mutations];
        this.mutations.push(...mutations);
    }

    // ===============
    // Observer on/off
    // ===============

    /**
     * Start observing mutations.
     */
    observe() {
        this.observer.observe(this.editable, OBSERVER_OPTIONS);
        this.isObserverConnected = true;
    }

    /**
     * Disconnect the observer to stop observing mutations.
     */
    disconnect() {
        this.flush();
        this.observer.disconnect();
        this.isObserverConnected = false;
    }

    /**
     * Execute {@link callback} while ignore all DOM mutation without
     * disconnecting the observer so as to keep updating the `oldValueManager`'s
     * state) ({ @see processNativeMutations }).
     *
     * /!\ This method should be used with extreme caution. Not observing some
     * mutations could lead to mutations that are impossible to undo/redo.
     *
     * /!\ Do not re-introduce nodes that had been already added to the DOM in a
     * commit ({ @see isObservedNode }).
     *
     * @param { Function } callback
     */
    ignore(callback) {
        const ignoreId = Math.floor(Math.random() * Math.pow(2, 52)).toString();
        this.ignoreMutationsIds.add(ignoreId);
        this.flush();
        this.isIgnoring = true;
        try {
            return callback();
        } finally {
            this.ignoreMutationsIds.delete(ignoreId);
            if (!this.ignoreMutationsIds.size) {
                this.flush();
                this.isIgnoring = false;
            }
        }
    }

    get isObserving() {
        return this.isObserverConnected && !this.isIgnoring;
    }

    /**
     * Any node that was added to the DOM without a mutation record in a commit
     * (typically due to {@link ignore}) is considered an unobserved
     * node.
     *
     * A known limitation to this approach is when a node that had been present
     * in the editable before (and thus has an entry in the nodeMap) is re-added
     * with {@link ignore}. Such node will not be flagged as
     * unobserved and history might become inconsistent.
     *
     * @param { Node } node
     * @returns { boolean }
     */
    isObservedNode(node) {
        return this.dependencies.domReference.hasNode(node);
    }

    // =======
    // Staging
    // =======

    /**
     * Process the given native mutation records (or take the observer's current
     * mutation records by default) and stage them, then notify.
     *
     * @param { Object } [options = {}]
     * @param { boolean } [options.silent = false] if false, notify that new records were handled
     */
    flush({ silent = false } = {}) {
        this.processAndStage(this.observer.takeRecords(), { silent });
    }

    /**
     * Process the given native mutation records (or take the observer's current
     * mutation records by default) and stage them, then notify.
     *
     * @param { NativeMutation[] } mutations
     * @param { Object } [options = {}]
     * @param { boolean } [options.silent = false] if false, notify that new records were handled
     * @param { boolean } [options.isRevision = false] set to true if the
     *      mutations were the result of a revision (undo/redo).
     */
    processAndStage(mutations, { silent = false, isRevision = false } = {}) {
        const processedMutations = this.processNativeMutations(mutations);
        const serializedMutations = this.serializeEditorMutations(processedMutations);
        if (!serializedMutations.length) {
            return;
        }
        this.stage(serializedMutations);
        for (const mutation of serializedMutations) {
            if (mutation.type === "attributes") {
                this.trigger("on_attribute_changed_handlers", mutation);
            }
        }
        // TODO modify `handleMutations` of web_studio to handle `undoOperation`.
        if (!silent) {
            this.trigger("on_new_records_handled_handlers", serializedMutations, isRevision);
            // Process potential new mutations caused by the handlers.
            this.flush({ silent: true });
        }
        this.dispatchContentUpdated();
    }

    /**
     * Update `this.mutations` to set the correct mutations on the next commit,
     * by processing and staging all new mutations, normalizing the mutated
     * nodes, and updating any other data that needs updating, including by
     * letting other plugins respond. Then returned the data object with the
     * added mutations.
     *
     * @param { EditorCommitData } data
     * @returns { EditorCommitData }
     */
    processPendingData(data) {
        const isRevision = !!data.origin;
        // Stage the observer's current changes.
        this.processAndStage(this.observer.takeRecords(), { isRevision });
        const currentMutationsCount = this.mutations.length;
        if (currentMutationsCount) {
            // Normalize the mutated nodes. Note: this can cause other commits
            // to be written.
            const commitRoot = this.getMutationsRoot(this.mutations) || this.editable;
            this.processThrough("normalize_processors", commitRoot);
            this.trigger("on_normalized_pending_mutations_handlers", isRevision);
            this.flush({ silent: true });
            if (currentMutationsCount === this.mutations.length) {
                // If there was no registered mutation during the normalization
                // commit, force the dispatch of a content_updated to allow i.e.
                // the hint plugin to react to non-observed changes (i.e. a div
                // becoming a baseContainer).
                this.dispatchContentUpdated();
            }
        }
        return { ...data, mutations: [...this.mutations] };
    }

    stageCustomMutation({ apply, revert }) {
        const customMutation = {
            type: "custom",
            // TODO: this definitely fails in collaborative since it's not
            // serializable. If we ever use it in a context that uses
            // collaboration, we'll need to adapt it.
            apply: () => {
                apply();
                this.stageCustomMutation({ apply, revert });
            },
            revert: () => {
                revert();
                this.stageCustomMutation({ apply: revert, revert: apply });
            },
        };
        this.stage(customMutation);
    }

    /**
     * Disable the warning in @see hasStagedMutations and return a function that
     * re-enables it.
     *
     * @returns { () => void }
     */
    disableHasStagedMutationsWarning() {
        this.ignoreHasStagedMutations = true;
        return () => {
            this.ignoreHasStagedMutations = false;
        };
    }

    /**
     * Return true if the staged changes include mutations of types
     * `characterData`, `remove` or `add`, false otherwise.
     *
     * @returns { boolean }
     */
    hasStagedMutations() {
        if (this.ignoreHasStagedMutations) {
            return false;
        }
        return !!this.mutations.find((m) => ["characterData", "remove", "add"].includes(m.type));
    }

    // ===================
    // Mutation processing
    // ===================

    /**
     * Filter through a batch of `NativeMutation`s then turn them into
     * `EditorMutation`s by adding information to them and splitting them so we
     * have individual records for each class change, each added node and each
     * removed nodes, and assign an ID to any added node.
     *
     * @param { NativeMutation[] } mutations
     * @returns { EditorMutation[] }
     */
    processNativeMutations(mutations) {
        this.trigger("on_will_filter_mutation_record_handlers", mutations);

        // Filter out same-textContent mutations. This needs to happen
        // first because it could affect the siblings computations below.
        mutations = mutations.filter((mutation) => {
            if (mutation.type === "childList") {
                // Check if a mutation consists of removing and adding a single
                // text node with the same text content, which occurs in Firefox
                // but is optimized away in Chrome.
                const { addedNodes, removedNodes } = mutation;
                const [firstAdded, firstRemoved] = [addedNodes[0], removedNodes[0]];
                if (
                    [addedNodes, removedNodes].every((nodes) => nodes.length === 1) &&
                    [firstAdded, firstRemoved].every((node) => node.nodeType === Node.TEXT_NODE) &&
                    firstAdded.textContent === firstRemoved.textContent
                ) {
                    const oldId = this.dependencies.domReference.getNodeId(firstRemoved);
                    if (oldId) {
                        this.dependencies.domReference.set(oldId, firstAdded);
                        return false;
                    }
                }
            }
            return true;
        });

        // Build a map of childList trees for all the mutations.
        const childListToTrees = this.createChildListToTreesMap(mutations);

        // Track the attributes/characterData mutation occurrences.
        const [isFirstAttribute, isFirstCharData] = [trackOccurrencesPair(), trackOccurrences()];
        const isFirstOccurrence = (mutation) =>
            mutation.type === "attributes"
                ? isFirstAttribute(mutation.target, mutation.attributeName)
                : isFirstCharData(mutation.target);

        // Now do the processing.
        return mutations
            .flatMap((mutation) => {
                if (!this.isObservedNode(mutation.target)) {
                    return false;
                }
                const isSavable =
                    this.isObserving &&
                    (this.checkPredicates("is_mutation_savable_predicates", mutation) ?? true);
                switch (mutation.type) {
                    case "attributes":
                    case "characterData": {
                        if (isSavable) {
                            // Keep only the first mutation record for each
                            // (node, attribute) pair. Mutation records of type
                            // "attribute" and "characterData" provide the old
                            // value, but not the new value. When multiple
                            // mutations occur in the same batch for an
                            // element's attribute or characterData, we only
                            // know the final value of the accumulated changes,
                            // which is the DOM's current state. The oldValue
                            // provided by mutations after the first one are
                            // intermediate states that we do not care about.
                            // Discarding them allows us to store a single
                            // record representing the accumulated changes,
                            // instead of reconstructing the new value
                            // introduced by each mutation.
                            if (isFirstOccurrence(mutation)) {
                                if (mutation.type === "attributes") {
                                    return this.processAttributesMutation(mutation);
                                } else {
                                    return this.processCharacterDataMutation(mutation);
                                }
                            }
                        } else {
                            // If the observer is disabled, store the last
                            // observed state of the target's affected property
                            // (attribute/class/textContent) and drop the
                            // record.
                            if (mutation.attributeName === "class") {
                                // If the record is a change in a class attribute, first split it so
                                // we can handle the old value of each class individually.
                                for (const clMutation of this.createClassListMutations(mutation)) {
                                    this.oldValueManager.store(clMutation);
                                }
                            } else {
                                this.oldValueManager.store(mutation);
                            }
                        }
                        return false;
                    }
                    case "childList": {
                        return (
                            isSavable && this.processChildListMutation(mutation, childListToTrees)
                        );
                    }
                }
            })
            .filter(Boolean);
    }

    /**
     * Process a native mutation of type "attributes" by returning `false` if it
     * should be ignored, or turning it into one or several `EditorMutation`s.
     *
     * This involves:
     * - splitting a change on the "class" attribute into an array of mutations
     *   of type "classList" @see createClassListMutations
     * - giving it a `value` property
     * - updating its `oldValue` property @see oldValueManager.apply
     *
     * @param { NativeMutation<"attributes"> } mutation
     * @returns { |
     *        EditorMutation<"attributes">
     *      | EditorMutation<"classList">[]
     *      | false }
     */
    processAttributesMutation(mutation) {
        if (
            // Skip the attributes change on the dom.
            mutation.target === this.editable ||
            mutation.attributeName === "contenteditable" ||
            // Skip system mutations.
            this.mutationFilteredAttributes.has(mutation.attributeName)
        ) {
            return false;
        }
        if (mutation.attributeName === "class") {
            return (
                this.createClassListMutations(mutation)
                    .map(this.oldValueManager.apply.bind(this.oldValueManager))
                    // Filter out no-op.
                    .filter((classRecord) => classRecord.value !== classRecord.oldValue)
            );
        } else {
            const processedMutation = this.oldValueManager.apply(
                /** @type { EditorMutation<"attributes"> } */ {
                    ...pick(mutation, "type", "target", "attributeName", "oldValue"),
                    value: mutation.target.getAttribute(mutation.attributeName),
                }
            );
            if (processedMutation.value === processedMutation.oldValue) {
                // Filter out no-op.
                return false;
            }
            return processedMutation;
        }
    }

    /**
     * Process a native mutation of type "characterData" by returning `false` if
     * it should be ignored, or turning it into one an `EditorMutation`.
     *
     * This involves:
     * - giving it a `value` property
     * - updating its `oldValue` property @see oldValueManager.apply
     *
     * @param {NativeMutation<"characterData">} mutation
     * @returns {EditorMutation<"characterData"> | false}
     */
    processCharacterDataMutation(mutation) {
        const processedMutation = this.oldValueManager.apply(
            /** @type { EditorMutation<"characterData"> } */ {
                ...pick(mutation, "type", "target", "oldValue"),
                value: mutation.target.textContent,
            }
        );
        // Filter out no-ops.
        return processedMutation.value === processedMutation.oldValue ? false : processedMutation;
    }

    /**
     * Process a native mutation of type "childList" by returning `false` if it
     * should be ignored, or turning it into an array of single-node
     * `EditorMutation`s of types "add" and/or "remove".
     *
     * This involves:
     * - assigning IDs to all added nodes
     * - splitting the record into one record per item in the `addedNodes` and
     *   `removedNodes` arrays
     * - giving each newly created record the native mutation's target as
     *   `parent` property
     * - giving each newly created record a `tree` property containing the tree
     *   of the record's corresponding `addedNodes` or `removedNodes` item.
     *
     * Note: Splitting the record requires having build a `ChildListToTreesMap`
     * with @see createChildListToTreesMap using all the records in the batch.
     *
     * @param { NativeMutation<"childList"> } mutation
     * @param { ChildListToTreesMap } childListToTrees
     * @returns { EditorMutation<"add" | "remove">[] | false }
     */
    processChildListMutation(mutation, childListToTrees) {
        if (!this.dependencies.domReference.hasNode(mutation.target)) {
            throw new Error("Unknown parent node");
        }

        const trees = childListToTrees.get(mutation);

        // Filter out unobserved nodes in the removed trees.
        const removeUnobservedNodes = (tree) =>
            this.isObservedNode(tree.node)
                ? {
                      node: tree.node,
                      children: tree.children.map(removeUnobservedNodes).filter(Boolean),
                  }
                : null;
        trees.removed = trees.removed.map(removeUnobservedNodes).filter(Boolean);
        childListToTrees.set(mutation, trees); // TODO AGE: probably not necessary.

        // Invalidate sibling references to unobserved nodes
        const previousSibling =
            mutation.previousSibling === null || this.isObservedNode(mutation.previousSibling)
                ? mutation.previousSibling
                : undefined;
        const nextSibling =
            mutation.nextSibling === null || this.isObservedNode(mutation.nextSibling)
                ? mutation.nextSibling
                : undefined;

        if (
            // Filter out no-op
            (!trees.added.length && !trees.removed.length) ||
            // Filter out mutation without a valid position for node insertion
            (previousSibling === undefined && nextSibling === undefined)
        ) {
            return false;
        }

        // Assign ids to newly added childList nodes early so later records in
        // the same `MutationObserver` batch can resolve them (notably in
        // `isObservedNode`).
        trees.added
            .flatMap(treeToNodes)
            .filter((node) => !this.dependencies.domReference.hasNode(node))
            .forEach((node) => this.dependencies.domReference.setNodeId(node, false));

        // Split the mutation into single node mutations.
        return [
            ...trees.removed.map((tree, index) => ({
                type: "remove",
                tree,
                parent: mutation.target,
                previousSibling,
                nextSibling: trees.removed[index + 1]?.node || nextSibling,
            })),
            ...trees.added.map((tree, index) => ({
                type: "add",
                tree,
                parent: mutation.target,
                previousSibling: trees.added[index - 1]?.node || previousSibling,
                nextSibling,
            })),
        ];
    }

    /**
     * Break down a single class attribute `NativeMutation` into individual
     * class addition/removal `EditorMutation`s for more precise history
     * tracking.
     *
     * @param { NativeMutation<"attributes"> } mutation
     * @returns { EditorMutation<"classList">[] }
     */
    createClassListMutations(mutation) {
        // oldValue can be nullish, or have extra spaces
        const { addedClasses, removedClasses } = this.getClassChanges(mutation);

        /** @type { (className: string, isAdded: boolean) => EditorMutation<"classList"> } */
        const createClassRecord = (className, isAdded) => ({
            type: "classList",
            target: mutation.target,
            className,
            value: isAdded,
            oldValue: !isAdded,
        });
        // Generate records for each class change, skipping system mutations.
        return [
            ...[...addedClasses].map((cls) => createClassRecord(cls, true)),
            ...[...removedClasses].map((cls) => createClassRecord(cls, false)),
        ].filter(
            (classRecord) =>
                !this.mutationFilteredClasses.has(classRecord.className) &&
                (this.checkPredicates("is_classlist_mutation_savable_predicates", classRecord) ??
                    true)
        );
    }

    /**
     * Return an object with the added and removed classes in a mutation on a class attribute.
     *
     * @param { NativeMutation<"attributes"> } mutation
     * @returns { { addedClasses: Set<string>, removedClasses: Set<string> } }
     */
    getClassChanges(mutation) {
        if (mutation.type === "attributes" && mutation.attributeName === "class") {
            const removeSystemClasses = (cls) =>
                new Set(cls && [...cls].filter((c) => c && !this.mutationFilteredClasses.has(c)));
            const classesBefore = removeSystemClasses(mutation.oldValue?.split(" "));
            const classesAfter = removeSystemClasses(mutation.target.classList);
            return {
                addedClasses: classesAfter.difference(classesBefore),
                removedClasses: classesBefore.difference(classesAfter),
            };
        } else {
            return {};
        }
    }

    /**
     * `NativeMutation` records of type "childList" do not contain information
     * about the descendants of the added/removed nodes at the time of the
     * mutation. This returns a map from the "childList" mutations in a batch to
     * their respective added/removed trees.
     *
     * @param { NativeMutation[] } mutations
     * @returns { ChildListToTreesMap }
     */
    createChildListToTreesMap(mutations) {
        /** @type { ChildListToTreesMap } */
        const childListToTreesMap = new WeakMap();
        /** @type { WeakMap<Node, Node[]> } */
        const childListSnapshot = new WeakMap();
        /**
         * @param {Node} node
         * @returns {Node[]}
         */
        const getChildListSnapshot = (node) => childListSnapshot.get(node) || childNodes(node);
        /**
         * @param {Node} node
         * @returns {Tree}
         */
        const makeSnapshotTree = (node) => ({
            node,
            children: getChildListSnapshot(node).map(makeSnapshotTree),
        });
        /**
         * Reconstructs the child list before a mutation based on the state
         * after it and the child list modifications
         *
         * @param {Node[]} childListAfter
         * @param {NativeMutation} record
         * @returns {Node[]}
         */
        const reconstructChildList = (childListAfter, record) => {
            const { removedNodes, previousSibling, nextSibling } = record;
            const previousSiblingNodes = previousSibling
                ? childListAfter.slice(0, childListAfter.indexOf(previousSibling) + 1)
                : [];
            const nextSiblingNodes = nextSibling
                ? childListAfter.slice(childListAfter.indexOf(nextSibling))
                : [];
            return [...previousSiblingNodes, ...removedNodes, ...nextSiblingNodes];
        };
        mutations.toReversed().forEach((/** @type { NativeMutation } */ record) => {
            if (record.type === "childList") {
                childListToTreesMap.set(record, {
                    added: [...record.addedNodes].map(makeSnapshotTree),
                    removed: [...record.removedNodes].map(makeSnapshotTree),
                });
                // Update snapshot for previous mutations
                const childListAfterMutation = getChildListSnapshot(record.target);
                const childListBefore = reconstructChildList(childListAfterMutation, record);
                childListSnapshot.set(record.target, childListBefore);
            }
        });
        return childListToTreesMap;
    }

    /**
     * Turn `EditorMutation`s into `SerializedMutation`s by replacing their
     * references to nodes with node IDs and serialized trees.
     *
     * @param { EditorMutation[] } records
     * @returns { SerializedMutation[] }
     */
    serializeEditorMutations(records) {
        return records.flatMap((record) => {
            switch (record.type) {
                case "characterData":
                case "classList":
                case "attributes": {
                    const nodeId = this.dependencies.domReference.getNodeId(record.target);
                    return { ...omit(record, "target"), nodeId };
                }
                case "add":
                case "remove": {
                    const [nextNodeId, previousNodeId] = [
                        record.nextSibling,
                        record.previousSibling,
                    ].map((sibling) =>
                        // Preserve undefined and null values
                        sibling ? this.dependencies.domReference.getNodeId(sibling) : sibling
                    );
                    // Note: IDs are assigned to added nodes in
                    // `processChildListMutation`.
                    return {
                        type: record.type,
                        nodeId: this.dependencies.domReference.getNodeId(record.tree.node),
                        parentNodeId: this.dependencies.domReference.getNodeId(record.parent),
                        serializedNode: this.dependencies.domReference.serializeTree(record.tree),
                        nextNodeId,
                        previousNodeId,
                    };
                }
                default: {
                    return record;
                }
            }
        });
    }

    // ===========================
    // Commit application/reversal
    // ===========================

    /**
     * @param { SerializedMutation[] } mutations
     * @param { Object } options
     * @param { boolean } options.ensureNewMutations whether to ensure new
     *        mutations are generated when applying the mutations
     * @param { boolean } options.areReversed whether the mutations are the
     *        reverse of other mutations
     */
    applyMutations(mutations, { ensureNewMutations = false, areReversed = false } = {}) {
        if (ensureNewMutations) {
            this.fixClassListMutationsToEnsureNewMutations(mutations);
        }
        for (const mutation of mutations) {
            switch (mutation.type) {
                case "custom": {
                    mutation.apply();
                    break;
                }
                case "characterData": {
                    const node = this.dependencies.domReference.getNodeById(mutation.nodeId);
                    if (node) {
                        node.textContent = mutation.value;
                    }
                    break;
                }
                case "classList": {
                    const node = this.dependencies.domReference.getNodeById(mutation.nodeId);
                    if (node) {
                        toggleClass(node, mutation.className, mutation.value);
                    }
                    break;
                }
                case "attributes": {
                    const options = { ensureNewMutations, wasReversed: areReversed };
                    this.applyAttributesMutation(mutation, options);
                    break;
                }
                case "remove": {
                    this.applyRemoveMutation(mutation);
                    break;
                }
                case "add": {
                    this.applyAddMutation(mutation);
                    break;
                }
            }
        }
    }

    /**
     * @param { SerializedMutation<"attributes"> } mutation
     * @param { Object } options
     * TODO AGE: rename and re-document this param:
     * @param { boolean } [options.ensureNewMutations = false] whether the mutation is being used
     *        to create a new commit and requires to ensure new mutations are generated
     * @param { boolean } [options.wasReversed = false] whether the change was reversed
     */
    applyAttributesMutation(mutation, options = {}) {
        const node = this.dependencies.domReference.getNodeById(mutation.nodeId);
        if (node) {
            const { value } = this.processThrough("attribute_change_processors", mutation, options);
            if (!this.delegateTo("set_attribute_overrides", node, mutation.attributeName, value)) {
                if (value === null) {
                    node.removeAttribute(mutation.attributeName);
                } else {
                    node.setAttribute(mutation.attributeName, value);
                }
            }
        }
    }

    /**
     * @param { SerializedMutation<"add"> } mutation
     */
    applyAddMutation(mutation) {
        const { nodeId, serializedNode, parentNodeId, nextNodeId, previousNodeId } = mutation;

        const toAdd =
            this.dependencies.domReference.getNodeById(nodeId) ||
            this.dependencies.domReference.unserializeNode(serializedNode);
        if (!toAdd) {
            return;
        }

        const parent = this.dependencies.domReference.getNodeById(parentNodeId);
        if (!parent) {
            console.warn("Mutation could not be applied, parent node is missing.", mutation);
            return;
        }
        if (previousNodeId === null) {
            parent.prepend(toAdd);
            return;
        }
        if (nextNodeId === null) {
            parent.append(toAdd);
            return;
        }
        const isValid = (node) => node?.parentNode === parent;
        const previousNode = this.dependencies.domReference.getNodeById(previousNodeId);
        if (isValid(previousNode)) {
            previousNode.after(toAdd);
            return;
        }
        const nextNode = this.dependencies.domReference.getNodeById(nextNodeId);
        if (isValid(nextNode)) {
            nextNode.before(toAdd);
            return;
        }
        console.warn("Mutation could not be applied, reference nodes are invalid.", mutation);
    }

    /**
     * @param { SerializedMutation<"remove"> } mutation
     */
    applyRemoveMutation(mutation) {
        const parent = this.dependencies.domReference.getNodeById(mutation.parentNodeId);
        const toRemove = this.dependencies.domReference.getNodeById(mutation.nodeId);
        if (!toRemove) {
            console.warn("Mutation could not be applied, node to remove is unknown.", mutation);
            return;
        }
        if (toRemove.parentElement !== parent) {
            console.warn("Mutation could not be applied, parent node does not match.", mutation);
            return;
        }
        toRemove.remove();
    }

    applyCustomMutation({ apply, revert }) {
        apply();
        this.stageCustomMutation({ apply, revert });
    }

    /**
     * Take a batch of mutations, reverse both their effect and their order,
     * then apply that.
     *
     * @param { SerializedMutation[] } mutations
     * @param { Object } options
     * @param { boolean } options.ensureNewMutations whether to ensure new
     *        mutations are generated when applying the mutations
     */
    revertMutations(mutations, { ensureNewMutations = false } = {}) {
        const reversedMutations = mutations.map((mutation) => {
            switch (mutation.type) {
                case "characterData":
                case "classList":
                case "attributes":
                    return { ...mutation, value: mutation.oldValue, oldValue: mutation.value };
                case "remove":
                    return { ...mutation, type: "add" };
                case "add":
                    return { ...mutation, type: "remove" };
                case "custom":
                    return { ...mutation, apply: mutation.revert, revert: mutation.apply };
                default:
                    throw new Error(`Unknown mutation type: ${mutation.type}`);
            }
        });
        this.applyMutations(reversedMutations.toReversed(), {
            ensureNewMutations,
            areReversed: true,
        });
    }

    /**
     * When applying mutations for a new commit, we expect them to produce
     * observable mutations, which will then be stored in a new commit. However,
     * there are situations where applying a classList mutation would not
     * produce an observable mutation:
     * - adding a class that is already present
     * - removing a class that is already absent
     * These scenarios might happen due to the class having been already added
     * or removed by a previous unobserved mutation. We want, nevertheless to
     * produce the observable mutation of adding/removing this class, as this
     * does correspond to a state change in observable history and should be
     * included in the new commit. In order to produce such observable
     * mutations, we set the dom state to the one that would produce the desired
     * result. This is equivalent to restoring the dom to the observed state in
     * recorded history before applying a mutation, that is, oldValue (as
     * oldValue is always !value for staged classList records).
     *
     * @param { EditorMutation[] } mutations
     */
    fixClassListMutationsToEnsureNewMutations(mutations) {
        const isFirstOcurrence = trackOccurrencesPair();
        // Mutations that when applied would not produce observable classList mutations
        const nonObservableClassMutations = mutations
            .filter((mutation) => mutation.type === "classList")
            .filter(({ nodeId, className }) => isFirstOcurrence(nodeId, className))
            .map((mutation) => ({
                ...mutation,
                node: this.dependencies.domReference.getNodeById(mutation.nodeId),
            }))
            .filter(({ node, className, value }) => value === node?.classList.contains(className));
        if (nonObservableClassMutations.length) {
            const setToOldValue = ({ node, className, oldValue }) =>
                toggleClass(node, className, oldValue);

            // Set the non-observable class mutations to their old value,
            // without observing it.
            this.disconnect();
            nonObservableClassMutations.forEach(setToOldValue);
            this.observe();
        }
    }

    // =============
    // Miscellaneous
    // =============

    /**
     * Returns the deepest common ancestor element of the given mutations.
     * @param { (EditorMutation)[] } mutations - The array of mutations.
     * @returns { HTMLElement | null } - The common ancestor element.
     */
    getMutationsRoot(mutations) {
        const nodes = mutations
            .map((m) => this.dependencies.domReference.getNodeById(m.parentNodeId || m.nodeId))
            .filter((node) => this.editable.contains(node));
        let commonAncestor = getCommonAncestor(nodes, this.editable);
        if (commonAncestor?.nodeType === Node.TEXT_NODE) {
            commonAncestor = commonAncestor.parentElement;
        }
        return commonAncestor;
    }

    dispatchContentUpdated() {
        if (this.mutations.length) {
            // @todo @phoenix remove this?
            // @todo @phoenix this includes previous mutations that were already
            // stored in the current commit. Ideally, it should only include the new ones.
            const root = this.getMutationsRoot(this.mutations);
            if (root) {
                this.trigger("on_content_updated_handlers", root);
            }
        }
    }
}

/**
 * @typedef { Object } OldValues
 * @property { Map<string, string> } attributes
 * @property { Map<string, boolean> } classList
 * @property { Map<string, string> } characterData
 */
/**
 * This class ensures mutation records have the correct historical `oldValue` by
 * checking against the last observed state.
 *
 * @see processNativeMutations
 *
 * - When mutations are observed, it is used to update a record's `oldValue`
 *   with the last observed state. @see apply
 * - When mutations are ignored, we store the record's `oldValue` for a node's
 *   attribute/class/textContent as the last observed value. @see store
 *   As multiple mutations to the same node-attribute/class/textContent can
 *   happen with the observer disabled, we store only the first value
 *   encountered for each node-attribute/class/text. This way, we capture the
 *   state as it was before any modification in the disabled observer sequence
 *   began.
 */
class OldValueManager {
    constructor() {
        this.reset();
    }

    reset() {
        /** @type { WeakMap<Node, OldValues } */
        this.state = new WeakMap();
    }

    /**
     * @param { Node } target
     * @returns { OldValues }
     */
    createEntry(target) {
        /** @type { OldValues } */
        const oldValues = {
            attributes: new Map(),
            classList: new Map(),
            characterData: new Map(),
        };
        this.state.set(target, oldValues);
        return oldValues;
    }

    /**
     * @param { NativeMutation<"attributes"|"characterData"> | EditorMutation<"classList"> } mutation
     */
    store(mutation) {
        const oldValues = this.state.get(mutation.target) || this.createEntry(mutation.target);
        const map = oldValues[mutation.type];
        const key = this.getMutationKey(mutation);
        // Only store it if not already stored.
        if (!map.has(key)) {
            map.set(key, mutation.oldValue);
        }
    }

    /**
     * Get the stored `oldValue` for the given mutation and return the mutation
     * object updated with that `oldValue` if found, unchanged otherwise.
     *
     * @template { NativeMutationType } T
     * @param { EditorMutation<T>} mutation
     * @returns { EditorMutation<T> }
     */
    apply(mutation) {
        const oldValues = this.state.get(mutation.target) || this.createEntry(mutation.target);
        const map = oldValues[mutation.type];
        const key = this.getMutationKey(mutation);
        if (map.has(key)) {
            const lastObservedValue = map.get(key);
            map.delete(key); // Remove entry, so it won't be used again.
            // Without removing the entry, the same historical value might be
            // incorrectly applied to future mutation records targeting the same
            // attribute/class of the same element, which would create incorrect
            // history mutations.
            return { ...mutation, oldValue: lastObservedValue };
        } else {
            return mutation;
        }
    }

    /**
     * @param { NativeMutation<"attributes"|"characterData"> | EditorMutation<"classList"> } mutation
     * @returns { string }
     */
    getMutationKey(mutation) {
        switch (mutation.type) {
            case "attributes":
                return mutation.attributeName;
            case "classList":
                return mutation.className;
            case "characterData":
                return "textContent";
            default:
                throw new Error(`Unsupported mutation type: ${mutation.type}`);
        }
    }
}
