import React from 'react';
import type Konva from 'konva';
import { Shape } from 'react-konva';
import type { DesignElement } from '../../store/designStore';
import { getShapeBox } from '../../utils/shapePaths';

const pathCache = new Map<string, Path2D>();
const getPath2D = (d: string) => {
    let p = pathCache.get(d);
    if (!p) {
        p = new Path2D(d);
        pathCache.set(d, p);
    }
    return p;
};

type ShapePathProps = Omit<Konva.ShapeConfig, 'sceneFunc' | 'hitFunc'> & {
    el: Pick<DesignElement, 'path' | 'pathBox' | 'pathStrokeWidth' | 'pathRound' | 'fill'>;
};

/**
 * A vector shape element: its path is drawn stretched to the node's
 * width/height, so the node keeps scale 1 like every other element (scale is
 * left to animations and the transformer). The whole box is clickable.
 */
export const ShapePath = React.forwardRef<Konva.Shape, ShapePathProps>(function ShapePath({ el, ...props }, ref) {
    const color = el.fill || '#000000';
    return (
        <Shape
            ref={ref}
            {...props}
            fill={color}
            sceneFunc={(context, shape) => {
                if (!el.path) return;
                const [bw, bh] = getShapeBox(el);
                const ctx = context._context;
                ctx.save();
                ctx.scale(shape.width() / bw, shape.height() / bh);
                const path = getPath2D(el.path);
                if (el.pathStrokeWidth && el.pathStrokeWidth > 0) {
                    ctx.lineWidth = el.pathStrokeWidth;
                    ctx.lineCap = el.pathRound ? 'round' : 'butt';
                    ctx.lineJoin = el.pathRound ? 'round' : 'miter';
                    ctx.strokeStyle = color;
                    ctx.stroke(path);
                } else {
                    ctx.fillStyle = color;
                    ctx.fill(path, 'evenodd');
                }
                ctx.restore();
            }}
            hitFunc={(context, shape) => {
                context.beginPath();
                context.rect(0, 0, shape.width(), shape.height());
                context.closePath();
                context.fillStrokeShape(shape);
            }}
        />
    );
});
