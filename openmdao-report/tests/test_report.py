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

"""Run against the installed plugin, including OpenMDAO entry point discovery."""

import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

import openmdao.api as om


class Double(om.ExplicitComponent):
    calls = 0

    def setup(self):
        self.add_input("x")
        self.add_output("y")

    def compute(self, inputs, outputs):
        self.calls += 1
        outputs["y"] = 2 * inputs["x"]


class TestReport(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.addCleanup(os.chdir, os.getcwd())
        os.chdir(directory.name)

    @patch.dict(os.environ, OPENMDAO_REPORTS="n2,prelude")
    def test_normal_run(self):
        p = om.Problem(name="wing")
        self.addCleanup(p.cleanup)
        group = p.model.add_subsystem("wing", om.Group(), promotes=["*"])
        double = group.add_subsystem("lift", Double(), promotes=["*"])
        p.model.add_subsystem("wing_lift", om.ExecComp("z = y**2 + x"), promotes=["*"])
        p.model.add_design_var("x")
        p.model.add_objective("z")
        p.driver = om.ScipyOptimizeDriver()
        p.setup()
        p.set_val("x", 3.)
        p.run_model()

        self.assertEqual(double.calls, 1)
        self.assertEqual(p.get_val("z").item(), 39.)
        reports = Path(p.get_reports_dir())
        self.assertTrue((reports / "n2.html").exists())
        data = json.loads((reports / "prelude.json").read_text())
        driver, group, square = data["disciplines"]
        self.assertEqual(driver["type"], "driver")
        self.assertEqual(driver["name"], "ScipyOptimizeDriver")
        self.assertEqual(group["type"], "group")
        self.assertEqual(group["disciplines"], [{
            "id": "sys-wing-lift", "name": "lift", "type": "explicit",
            "inputs": ["x"], "outputs": ["y"],
        }])
        self.assertEqual(square["id"], "sys-wing_lift")
        self.assertCountEqual(data["connections"], [
            {"source": "driver.x", "sink": "sys-wing-lift.x"},
            {"source": "driver.x", "sink": "sys-wing_lift.x"},
            {"source": "sys-wing-lift.y", "sink": "sys-wing_lift.y"},
            {"source": "sys-wing_lift.z", "sink": "driver.z"},
        ])

    def test_final_setup_without_running(self):
        p = om.Problem(name="structure", reports=["prelude"])
        self.addCleanup(p.cleanup)
        p.model.add_subsystem("data", om.IndepVarComp("load", 45678.9))
        group = p.model.add_subsystem("loop", om.Group())
        group.nonlinear_solver = om.NewtonSolver(solve_subsystems=False)
        group.linear_solver = om.DirectSolver()
        group.add_subsystem("balance", om.BalanceComp("force"))
        p.model.connect("data.load", "loop.balance.rhs:force")
        p.setup()
        p.final_setup()

        raw = (Path(p.get_reports_dir()) / "prelude.json").read_text()
        self.assertNotIn("45678.9", raw)
        self.assertNotIn("_auto_ivc", raw)
        data = json.loads(raw)
        block, loop = data["disciplines"]
        self.assertEqual(block["type"], "datablock")
        nonlinear, linear, balance = loop["disciplines"]
        self.assertEqual(nonlinear["solverDefinition"], {"kind": "nonlinear"})
        self.assertEqual(linear["solverDefinition"], {"kind": "linear"})
        self.assertEqual(balance["type"], "implicit")
        self.assertEqual(data["connections"], [
            {"source": "sys-data.load", "sink": "sys-loop-balance.rhs:force"},
        ])

    @patch.dict(os.environ, OPENMDAO_REPORTS="prelude")
    def test_disabled_problem(self):
        p = om.Problem(name="disabled", reports=False)
        self.addCleanup(p.cleanup)
        p.model.add_subsystem("double", Double())
        p.setup()
        p.run_model()
        self.assertFalse((Path(p.get_reports_dir()) / "prelude.json").exists())

    def test_distributed_problem_skips_export_on_every_rank(self):
        from prelude_report import _report

        problem = Mock()
        problem.comm.size = 2
        problem.comm.rank = 0
        with self.assertWarnsRegex(UserWarning, "serial problems"):
            _report(problem)
        problem.comm.rank = 1
        _report(problem)
        problem.get_reports_dir.assert_not_called()

    def test_export_error_does_not_abort_analysis(self):
        p = om.Problem(name="unwritable", reports=["prelude"])
        self.addCleanup(p.cleanup)
        double = p.model.add_subsystem("double", Double())
        p.setup()
        with patch("prelude_report._diagram", side_effect=ValueError("invalid metadata")):
            with self.assertWarnsRegex(UserWarning, "invalid metadata"):
                p.run_model()
        self.assertEqual(double.calls, 1)
