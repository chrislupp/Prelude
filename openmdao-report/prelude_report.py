# Prelude: An augmented N2 diagram editor for multidisciplinary design
# optimization
#
# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Christopher Lupp
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#     http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.
#
# Distribution A: This work has been cleared for public release, distribution
# unlimited, case number: AFRL-2026-2487.
#
# The views expressed are those of the authors and do not reflect the
# official guidance or position of the United States Government, the
# Department of Defense or of the United States Air Force.
#
# Statement from DoD: The Appearance of external hyperlinks does not
# constitute endorsement by the United States Department of Defense (DoD) of
# the linked websites, of the information, products, or services contained
# therein. The DoD does not exercise any editorial, security, or other
# control over the information you may find at these locations.

"""An opt-in OpenMDAO report. Only model structure goes into the diagram."""

import json
from pathlib import Path
import warnings


def register():
    from openmdao.utils.reports_system import register_report

    register_report("prelude", _report, "Editable Prelude diagram",
                    "Problem", "final_setup", "post")


def _report(problem):
    # A local system_iter on rank zero would silently omit remote subsystems.
    if problem.comm.size > 1:
        if problem.comm.rank == 0:
            warnings.warn("Prelude export skipped. Only serial problems are supported.")
        return

    try:
        path = Path(problem.get_reports_dir()) / "prelude.json"
        path.write_text(json.dumps(_diagram(problem), indent=2) + "\n", encoding="utf-8")
    except Exception as exc:
        # A failed report should not cost the user a simulation.
        warnings.warn(f"Could not export the Prelude diagram: {exc}")


def _system_id(path):
    # OpenMDAO subsystem names cannot contain hyphens. Keep a_b and a.b
    # distinct while reserving dots for Prelude's element.variable syntax.
    return "sys-" + path.replace(".", "-")


def _endpoint(absolute):
    path, variable = absolute.rsplit(".", 1)
    return f"{_system_id(path)}.{variable}"


def _children(group):
    import openmdao.api as om

    children = []
    for kind, solver, default in (
        ("nonlinear", group.nonlinear_solver, om.NonlinearRunOnce),
        ("linear", group.linear_solver, om.LinearRunOnce),
    ):
        if solver is not None and not isinstance(solver, default):
            children.append({
                "id": f"{kind}-{_system_id(group.pathname)}",
                "type": "solver",
                "name": type(solver).__name__,
                "solverDefinition": {"kind": kind},
            })

    for system in group.system_iter(recurse=False):
        if system.pathname == "_auto_ivc":
            continue
        element = {"id": _system_id(system.pathname), "name": system.name}
        if isinstance(system, om.Group):
            element["type"] = "group"
            element["disciplines"] = _children(system)
        else:
            if isinstance(system, om.IndepVarComp):
                element["type"] = "datablock"
            elif isinstance(system, om.ImplicitComponent):
                element["type"] = "implicit"
            else:
                element["type"] = "explicit"
            for side in ("input", "output"):
                names = system.get_io_metadata(iotypes=side, metadata_keys=())
                if names:
                    element[side + "s"] = list(names)
        children.append(element)
    return children


def _driver_ports(variables):
    # A response alias or promoted name may be qualified or share its last
    # segment with another port. Give each a distinct, dot-free label.
    ports = {}
    for meta in variables.values():
        base = (meta.get("alias") or meta["name"]).replace(".", "-")
        label = base
        number = 1
        while label in ports:
            number += 1
            label = f"{base}-{number}"
        ports[label] = meta["source"]
    return ports


def _diagram(problem):
    model = problem.model
    elements = _children(model)
    designs = _driver_ports(model.get_design_vars())
    responses = _driver_ports(model.get_responses())
    if designs or responses:
        elements.insert(0, {
            "id": "driver", "name": type(problem.driver).__name__, "type": "driver",
            "inputs": list(responses), "outputs": list(designs),
        })

    # Use resolved absolute names, including promoted connections. A design
    # variable comes from the driver. Other auto-IVC inputs stay open.
    driven = {source: f"driver.{port}" for port, source in designs.items()}
    connections = []

    def connect(source, sink):
        if source in driven:
            output = driven[source]
        elif source.startswith("_auto_ivc."):
            return
        else:
            output = _endpoint(source)
        connections.append({"source": output, "sink": sink})

    # OpenMDAO 3.39 has no public get_source. Its resolved map also avoids
    # re-resolving absolute names as promoted names in later versions.
    for sink, source in model._conn_global_abs_in2out.items():
        connect(source, _endpoint(sink))
    for port, source in responses.items():
        connect(source, f"driver.{port}")
    return {"disciplines": elements, "connections": connections}
