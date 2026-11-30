#!/usr/bin/env python3
"""A small IFC4 model for the BIM takeoff tests (metres): storeys Foundation 0.0 / Ground 1.0 /
First 4.0 / Roof 7.5, with known volumes:

* 4 footings F1 2.0 x 2.0 x 0.5 (2.0 m3 each) on plain concrete 2.4 x 2.4 x 0.1 ("PC-F1")
* 4 columns C1 0.3 x 0.5 x 6.0 (0.9 m3 each)
* tie beam TB1 0.3 x 0.6 x 6.0 between two footings
* beam B1 0.25 x 0.6 x 5.0 on the first floor
* slab S1: an L shape (6 x 5 minus 3 x 2 = 24 m2) x 0.2 m on the first floor (4.8 m3)
* a 0.2 x 0.6 x 10 m concrete parapet on the roof and a block wall (not concrete)

Usage: python3 make_ifc.py out.ifc
"""
import sys

import ifcopenshell
import ifcopenshell.api as api
import numpy as np


def main(out: str) -> None:
    m = api.run("project.create_file", version="IFC4")
    proj = api.run("root.create_entity", m, ifc_class="IfcProject", name="Test villa")
    api.run("unit.assign_unit", m, length={"is_metric": True, "raw": "METERS"})
    ctx = api.run("context.add_context", m, context_type="Model")
    body = api.run("context.add_context", m, context_type="Model", context_identifier="Body", target_view="MODEL_VIEW", parent=ctx)
    site = api.run("root.create_entity", m, ifc_class="IfcSite", name="Site")
    bldg = api.run("root.create_entity", m, ifc_class="IfcBuilding", name="Villa")
    api.run("aggregate.assign_object", m, relating_object=proj, products=[site])
    api.run("aggregate.assign_object", m, relating_object=site, products=[bldg])
    storeys = {}
    for name, elev in (("00-FOUNDATION", 0.0), ("01-GROUND", 1.0), ("02-FIRST", 4.0), ("03-ROOF", 7.5)):
        s = api.run("root.create_entity", m, ifc_class="IfcBuildingStorey", name=name)
        s.Elevation = elev
        api.run("aggregate.assign_object", m, relating_object=bldg, products=[s])
        storeys[name] = s

    def material(name):
        return api.run("material.add_material", m, name=name)

    concrete, block, lean = material("Concrete C30"), material("Concrete block masonry"), material("Lean concrete")

    def place(el, x, y, z, rot=0.0):
        mat = np.eye(4)
        c, s = np.cos(np.radians(rot)), np.sin(np.radians(rot))
        mat[:3, :3] = [[c, -s, 0], [s, c, 0], [0, 0, 1]]
        mat[:3, 3] = [x, y, z]
        api.run("geometry.edit_object_placement", m, product=el, matrix=mat)

    def box(cls, name, storey, x, y, z, dx, dy, dz, mat, rot=0.0, ptype=None, points=None):
        el = api.run("root.create_entity", m, ifc_class=cls, name=name, predefined_type=ptype)
        api.run("spatial.assign_container", m, relating_structure=storeys[storey], products=[el])
        if points:
            prof = m.createIfcArbitraryClosedProfileDef("AREA", None, m.createIfcPolyline([m.createIfcCartesianPoint(p) for p in points + [points[0]]]))
        else:
            prof = m.createIfcRectangleProfileDef("AREA", None, m.createIfcAxis2Placement2D(m.createIfcCartesianPoint((0.0, 0.0))), dx, dy)
        rep = api.run("geometry.add_profile_representation", m, context=body, profile=prof, depth=dz)
        api.run("geometry.assign_representation", m, product=el, representation=rep)
        place(el, x, y, z, rot)
        api.run("material.assign_material", m, products=[el], material=mat)
        return el

    pts = [(0, 0), (6, 0), (6, 5), (0, 5)]
    for i, (x, y) in enumerate(pts):
        box("IfcFooting", "PC-F1", "00-FOUNDATION", x, y, -0.1, 2.4, 2.4, 0.1, lean, ptype="PAD_FOOTING")
        box("IfcFooting", "F1", "00-FOUNDATION", x, y, 0.0, 2.0, 2.0, 0.5, concrete, ptype="PAD_FOOTING")
        box("IfcColumn", "C1", "00-FOUNDATION", x, y, 0.5, 0.3, 0.5, 6.0, concrete)
    # tie beam along y = 0 from x = 0 to 6 (profile is the section, extruded along the beam axis)
    tb = box("IfcBeam", "TB1", "00-FOUNDATION", 0.0, 0.0, 0.3, 0.3, 0.6, 6.0, concrete)
    mat = np.eye(4); mat[:3, :3] = [[0, 0, 1], [1, 0, 0], [0, 1, 0]]; mat[:3, 3] = [0.0, 0.0, 0.6]
    api.run("geometry.edit_object_placement", m, product=tb, matrix=mat)
    b1 = box("IfcBeam", "B1", "02-FIRST", 0.0, 5.0, 3.7, 0.25, 0.6, 5.0, concrete)
    mat = np.eye(4); mat[:3, :3] = [[0, 0, 1], [1, 0, 0], [0, 1, 0]]; mat[:3, 3] = [0.5, 5.0, 3.7]
    api.run("geometry.edit_object_placement", m, product=b1, matrix=mat)
    box("IfcSlab", "S1", "02-FIRST", 0, 0, 3.8, 0, 0, 0.2, concrete, ptype="FLOOR",
        points=[(0.0, 0.0), (6.0, 0.0), (6.0, 3.0), (3.0, 3.0), (3.0, 5.0), (0.0, 5.0)])
    box("IfcWall", "RC Parapet", "03-ROOF", 5.0, 0.0, 7.5, 10.0, 0.2, 0.6, concrete)
    box("IfcWall", "Block wall 200", "01-GROUND", 3.0, 2.5, 1.0, 6.0, 0.2, 3.0, block)
    m.write(out)


if __name__ == "__main__":
    main(sys.argv[1])
