/** Which value blocks may be dropped in which slots, and the shapes that show it. */
import * as Blockly from "blockly";
import { type ValueType, fitsSlot } from "./valueTypes.ts";
import { outputType } from "./typeInference.ts";

function isValueConnection(connection: Blockly.Connection): boolean {
  return (
    connection.type === Blockly.ConnectionType.INPUT_VALUE ||
    connection.type === Blockly.ConnectionType.OUTPUT_VALUE
  );
}

/** The type a slot asks for, or null when it takes any value. */
export function checkOf(connection: Blockly.Connection): ValueType | null {
  return (connection.getCheck()?.[0] as ValueType | undefined) ?? null;
}

/** Whether the value of `output` fits the slot of `input`. */
export function valueFits(input: Blockly.Connection, output: Blockly.Connection): boolean {
  return fitsSlot(outputType(output.getSourceBlock()), checkOf(input));
}

/**
 * Refuses a drop that cannot work, like a list in a number slot, but never a program that
 * already holds one: a workspace saved before slots had types still opens, and validation
 * points at the slot instead.
 */
export class DisblockConnectionChecker extends Blockly.ConnectionChecker {
  override doTypeChecks(a: Blockly.Connection, b: Blockly.Connection): boolean {
    return isValueConnection(a) || super.doTypeChecks(a, b);
  }

  override doDragChecks(
    a: Blockly.RenderedConnection,
    b: Blockly.RenderedConnection,
    distance: number,
  ): boolean {
    if (isValueConnection(a)) {
      const [input, output] = a.type === Blockly.ConnectionType.INPUT_VALUE ? [a, b] : [b, a];
      if (!valueFits(input, output)) {
        return false;
      }
    }
    return super.doDragChecks(a, b, distance);
  }
}

/**
 * Zelos draws yes/no values as hexagons and the rest as pills. Lists and objects get square
 * ends, so the slots that only take them do not look like ones to type in.
 */
class DisblockConstantProvider extends Blockly.zelos.ConstantProvider {
  override shapeFor(
    connection: Blockly.RenderedConnection,
  ): ReturnType<Blockly.zelos.ConstantProvider["shapeFor"]> {
    const check = isValueConnection(connection) ? checkOf(connection) : null;
    if ((check === "Array" || check === "Object") && this.SQUARED) {
      return this.SQUARED;
    }
    return super.shapeFor(connection);
  }
}

class DisblockRenderer extends Blockly.zelos.Renderer {
  protected override makeConstants_(): Blockly.zelos.ConstantProvider {
    return new DisblockConstantProvider();
  }
}

export const RENDERER_NAME = "disblock";

/** Every workspace uses the checker, the ones without a canvas included. */
export function registerConnections(): void {
  Blockly.registry.register(
    Blockly.registry.Type.CONNECTION_CHECKER,
    Blockly.registry.DEFAULT,
    DisblockConnectionChecker,
    true,
  );
  Blockly.blockRendering.register(RENDERER_NAME, DisblockRenderer);
}
