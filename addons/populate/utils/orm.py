from __future__ import annotations

import importlib
import logging
from ast import literal_eval
from pathlib import Path
from typing import TYPE_CHECKING

from odoo.fields import Domain
from odoo.modules import get_module_path
from odoo.tools import convert_file, topological_sort
from odoo.tools.safe_eval import safe_eval
from odoo.tools.view_validation import get_expression_field_names

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable

    from odoo.api import DomainType, Environment, ValuesType
    from odoo.models import Model

    from ..models.blueprint import Blueprint
    from ..models.session import Session

_loading_logger = logging.getLogger('odoo.addons.populate')

POPULATE_FOLDER_NAME = 'populate'


class VirtualField:
    """
    Represents a field that exists only during data generation and is not persisted to the database.

    Virtual fields serve as intermediate computation steps in the data population pipeline.

    Virtual fields are particularly useful when you need to compute intermediate values
    that multiple real fields depend on, avoiding redundant calculations or complex
    lambda expressions.

    Example:
       In a blueprint definition, you might use a virtual 'markup' field to compute
       the actual 'cost' and 'price' fields:

       ```json
       {
           'price': {'generator': 'scalar.float', 'start': 1, 'end': 10},
           'markup': {'virtual': true, 'eval': '0.3'},
           'cost': {'virtual': true, 'eval': 'price / (1 + markup)'},
           'stock_quantity': {'eval': 'int(cost * 2)'}
       }
       ```

       Here, 'markup' and 'cost' are computed but not saved; only 'stock_quantity' is persisted.
    """

    def __init__(self, model_name: str, field_name: str):
        self.model_name = model_name
        self.name = field_name
        self.type = 'virtual'
        self.required = False
        self.comodel_name = None

    def __str__(self):
        return f"{self.model_name}.{self.name}"

    def __repr__(self):
        return f"VirtualField({self.model_name!r}, {self.name!r})"


class DynamicDomain:
    """
    Lazy domain resolver that evaluates expressions with references at runtime.

    Returns static ``Domain`` if no field references are found.
    Otherwise, returns a ``DynamicDomain`` instance that resolves the domain
    when called with field values.

    :param `domain_expr`: Domain string with optional field references,
        e.g., ``"[('company_id', '=', company_id)]"``.

    **Example**:

        >>> d = DynamicDomain("[('company_id', '=', company_id)]")
        >>> d(company_id=3)
        [('company_id', '=', 3)]
    """
    __slots__ = ('_resolver', 'dynamic_fields')
    dynamic_fields: list[str]
    _resolver: Callable[..., DomainType]

    def __new__(cls, domain_expr: str) -> DynamicDomain | Domain:
        dynamic_fields = list(get_expression_field_names(domain_expr))
        if not dynamic_fields:
            return Domain(literal_eval(domain_expr))

        self = super().__new__(cls)
        object.__setattr__(self, 'dynamic_fields', dynamic_fields)
        object.__setattr__(self, '_resolver', safe_eval(f'lambda {', '.join(dynamic_fields)}: {domain_expr}'))
        return self

    def __call__(self, **depends: ValuesType) -> DomainType:
        return self._resolver(**{
            field_name: depends[field_name]
            for field_name in self.dynamic_fields
        })


def drop_pending_update(env: Environment, fnames: Iterable[str]):
    """Drop pending updates on dirty ``fnames`` for all models"""
    fnames = set(fnames)
    for field, ids in env.transaction.field_dirty.items():
        if field.name in fnames:
            ids.clear()

    # TODO(perf): can use the model from the field
    for model in env.values():
        model.invalidate_model(model._fields.keys() & fnames, flush=False)


def get_ref_domain(
    env: Environment,
    model_name: Model,
    ref: str,
    session: Session | None = None,
    blueprint: Blueprint | None = None,
) -> Domain:
    """Given a ref for a specific model, return a domain representing does records."""
    scope_domain = Domain.TRUE

    if session:
        scope_domain &= Domain('session_id', '=', session.id)

    if blueprint:
        scope_domain &= Domain('blueprint_id', '=', blueprint.id)

    ref, _, path = ref.partition('.')
    if path:
        # Heuristic to find the ref's model_name
        # -> get from the first 'create' job with said ref.
        ref_job = env['populate.job'].search(
            scope_domain
            & Domain([
                ('type', '=', 'create'),
                ('parent_id', '=', False),
                ('ref', '=', ref),
            ]),
            limit=1,
        )
        ref_job.ensure_one()
        populated_records = env[ref_job.model_name].browse(
            env['populate.model.data'].search(
                scope_domain
                & Domain([
                    ('ref', '=', ref),
                    ('res_model', '=', ref_job.model_name),
                ]),
            ).mapped('res_id'),
        )
        populated_corecords = populated_records.mapped(path)
        if populated_corecords._name != model_name:
            raise ValueError(env._(
                "Field path '%(path)s' from '%(ref)s' resulted in model '%(got)s', "
                "but expected '%(expected)s'",
                path=path,
                ref=ref,
                got=populated_corecords._name,
                expected=model_name,
            ))
        domain = Domain('id', 'in', populated_corecords.ids)
    else:
        populated_records_ids = env['populate.model.data']._search(
            scope_domain
            & Domain([
                ('ref', '=', ref),
                ('res_model', '=', model_name),
            ]),
        ).select('res_id')
        domain = Domain('id', 'in', populated_records_ids)
    return domain


def load_populate(env):
    """
    Scan installed modules for 'populate' folders and load data files.
    If it's a valid python module, import it.
    """
    _loading_logger.info("Populate module was installed or upgraded - scanning modules for populate data...")

    modules_installed = env['ir.module.module'].search([('state', '=', 'installed')])

    modules_deps = {}
    populate_folder_by_module_name = {}

    for module in modules_installed:
        module_path = get_module_path(module.name)
        if not module_path:
            continue

        populate_folder = Path(module_path) / POPULATE_FOLDER_NAME
        if not populate_folder.is_dir():
            continue

        modules_deps[module.name] = module.dependencies_id.mapped('name')
        populate_folder_by_module_name[module.name] = populate_folder

    module_names_sorted = topological_sort(modules_deps)

    for module_name in module_names_sorted:
        populate_folder = populate_folder_by_module_name[module_name]

        # If it's a valid python module, import it.
        # Allows for modules to define custom generators.
        if (populate_folder / '__init__.py').exists():
            populate_module = f'odoo.addons.{module_name}.{POPULATE_FOLDER_NAME}'
            _loading_logger.info("loading %s", populate_module)
            importlib.import_module(populate_module)

        data_files = sorted(
            file for file in populate_folder.iterdir()
            if file.is_file() and file.suffix.lower() == '.xml'
        )

        for data_file in data_files:
            relative_path = Path(f"{POPULATE_FOLDER_NAME}/{data_file.name}")
            _loading_logger.info("loading %s", Path(f"{module_name}/{relative_path}"))
            convert_file(
                env,
                module_name,
                filename=relative_path,
                idref=None,
                mode='init',
                noupdate=False,
            )
