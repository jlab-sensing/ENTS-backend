import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { act, render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ChartWrapper from '../ChartWrapper';
import { getMaxAxisAndStepValues } from '../alignAxis';
import { DateTime } from 'luxon';
import { Chart as ChartJS } from 'chart.js';
import PropTypes from 'prop-types';

const data = {
  datasets: [
    {
      label: 'test_label_1',
      data: [
        {
          x: 1717092000000,
          y: 33.560097739034404,
        },
        {
          x: 1717095600000,
          y: 33.02371338661374,
        },
        {
          x: 1717099200000,
          y: 32.95556642839305,
        },
        {
          x: 1717102800000,
          y: 32.8339073793597,
        },
        {
          x: 1717106400000,
          y: 32.73383777191601,
        },
        {
          x: 1717110000000,
          y: 32.63669920063599,
        },
        {
          x: 1717113600000,
          y: 32.55215167011296,
        },
        {
          x: 1717117200000,
          y: 32.48034676301022,
        },
        {
          x: 1717120800000,
          y: 32.4163324524363,
        },
        {
          x: 1717124400000,
          y: 32.36722560542942,
        },
        {
          x: 1717128000000,
          y: 32.32874327767308,
        },
        {
          x: 1717131600000,
          y: 32.298087715763316,
        },
        {
          x: 1717135200000,
          y: 32.26551214621335,
        },
        {
          x: 1717138800000,
          y: 32.22706505459998,
        },
        {
          x: 1717142400000,
          y: 32.172161365818276,
        },
        {
          x: 1717146000000,
          y: 32.11733170955372,
        },
        {
          x: 1717149600000,
          y: 32.06151163156207,
        },
        {
          x: 1717153200000,
          y: 32.00316048821652,
        },
        {
          x: 1717156800000,
          y: 31.905169077132616,
        },
        {
          x: 1717160400000,
          y: 31.757087487973166,
        },
        {
          x: 1717164000000,
          y: 31.584444383426437,
        },
        {
          x: 1717167600000,
          y: 31.42000370126643,
        },
        {
          x: 1717171200000,
          y: 31.265800948298267,
        },
        {
          x: 1717174800000,
          y: 31.122501867351783,
        },
        {
          x: 1717178400000,
          y: 31.06891320905183,
        },
        {
          x: 1717182000000,
          y: 31.03999751741015,
        },
        {
          x: 1717185600000,
          y: 31.00656703940381,
        },
        {
          x: 1717189200000,
          y: 30.984148243477815,
        },
      ],
      borderColor: 'orange',
      borderWidth: 2,
      fill: false,
      yAxisID: 'vwcAxis',
      radius: 2,
      pointRadius: 1,
    },
    {
      label: 'test_label_2',
      data: [
        {
          x: 1717092000000,
          y: 496,
        },
        {
          x: 1717095600000,
          y: 469,
        },
        {
          x: 1717099200000,
          y: 480,
        },
        {
          x: 1717102800000,
          y: 484,
        },
        {
          x: 1717106400000,
          y: 481,
        },
        {
          x: 1717110000000,
          y: 479,
        },
        {
          x: 1717113600000,
          y: 477,
        },
        {
          x: 1717117200000,
          y: 466,
        },
        {
          x: 1717120800000,
          y: 451,
        },
        {
          x: 1717124400000,
          y: 435,
        },
        {
          x: 1717128000000,
          y: 416,
        },
        {
          x: 1717131600000,
          y: 397,
        },
        {
          x: 1717135200000,
          y: 380,
        },
        {
          x: 1717138800000,
          y: 366,
        },
        {
          x: 1717142400000,
          y: 355,
        },
        {
          x: 1717146000000,
          y: 345,
        },
        {
          x: 1717149600000,
          y: 335,
        },
        {
          x: 1717153200000,
          y: 328,
        },
        {
          x: 1717156800000,
          y: 320,
        },
        {
          x: 1717160400000,
          y: 315,
        },
        {
          x: 1717164000000,
          y: 309,
        },
        {
          x: 1717167600000,
          y: 306,
        },
        {
          x: 1717171200000,
          y: 304,
        },
        {
          x: 1717174800000,
          y: 302,
        },
        {
          x: 1717178400000,
          y: 302,
        },
        {
          x: 1717182000000,
          y: 303,
        },
        {
          x: 1717185600000,
          y: 305,
        },
        {
          x: 1717189200000,
          y: 304,
        },
      ],
      borderColor: 'purple',
      borderWidth: 2,
      fill: false,
      yAxisID: 'ecAxis',
      radius: 2,
      pointRadius: 0,
      borderDash: [5, 5],
    },
  ],
  labels: [],
};

// VWC chart options
const { leftYMax, rightYMax, leftYStep, rightYStep } = getMaxAxisAndStepValues(
  data.datasets.filter((_, i) => i % 2 == 0),
  data.datasets.filter((_, i) => i % 2 == 1),
  10,
  10,
);

const chartOptions = {
  maintainAspectRatio: false,
  responsive: true,
  parsing: false,
  scales: {
    x: {
      position: 'bottom',
      title: {
        display: true,
        text: 'Time',
      },
      type: 'time',
      ticks: {
        autoSkip: false,
        autoSkipPadding: 50,
        maxRotation: 0,
        major: {
          enabled: true,
        },
      },
      time: {
        displayFormats: {
          hour: 'hh:mm a',
          day: 'MM/dd',
        },
      },
    },
    ecAxis: {
      type: 'linear',
      position: 'right',
      beginAtZero: true,
      suggestedMax: 650,
      title: {
        display: true,
        text: 'EC (µS/cm)',
      },
      ticks: {
        beginAtZero: true,
        stepSize: rightYStep,
      },
      min: 0,
      max: rightYMax,
    },
    vwcAxis: {
      type: 'linear',
      position: 'left',
      beginAtZero: true,
      suggestedMax: 0.65,
      title: {
        display: true,
        text: 'VWC (%)',
      },
      ticks: {
        beginAtZero: true,
        stepSize: leftYStep,
      },
      min: 0,
      max: leftYMax,
      grid: {
        drawOnChartArea: false,
      },
    },
  },
};

const streamChartOptions = {
  maintainAspectRatio: false,
  responsive: true,
  scales: {
    x: {
      position: 'bottom',
      title: {
        display: true,
        text: 'Time',
      },
      type: 'time',
      ticks: {
        autoSkip: false,
        autoSkipPadding: 50,
        maxRotation: 0,
        major: {
          enabled: true,
        },
        padding: 15,
      },
      grid: {
        tickLength: 15,
      },
      time: {
        displayFormats: {
          second: 'hh:mm:ss',
          minute: 'hh:mm',
          hour: 'hh:mm a',
          day: 'D',
        },
      },
      suggestedMin: DateTime.now().minus({ second: 10 }).toJSON(),
      suggestedMax: DateTime.now().toJSON(),
    },
    ecAxis: {
      type: 'linear',
      grace: '10%',
      position: 'right',
      beginAtZero: true,
      suggestedMax: 650,
      title: {
        display: true,
        text: 'EC (µS/cm)',
      },
    },
    vwcAxis: {
      type: 'linear',
      grace: '10%',
      position: 'left',
      beginAtZero: true,
      suggestedMax: 0.65,
      title: {
        display: true,
        text: 'VWC (%)',
      },
      grid: {
        drawOnChartArea: false,
      },
    },
  },
};

const firstX = data.datasets[0].data[0].x;
const lastX = data.datasets[0].data.at(-1).x;
const HOUR = 60 * 60 * 1000;

const MockChartWrapper = ({ id, data, streamChartOptions, chartOptions, stream }) => {
  return <ChartWrapper id={id} data={data} options={stream ? streamChartOptions : chartOptions} stream={stream} />;
};

MockChartWrapper.propTypes = {
  id: PropTypes.string,
  data: PropTypes.object,
  streamChartOptions: PropTypes.object,
  chartOptions: PropTypes.object,
  stream: PropTypes.bool,
};

describe('loading charts', () => {
  it('should render chart canvas', async () => {
    render(
      <MockChartWrapper
        id='vwc'
        data={data}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={false}
      />,
    );
    const chartElement = await screen.findByTestId(/chart-container/i, { options: { name: '' } });
    expect(chartElement).toBeInTheDocument();
  });

  it('should render chart labels', async () => {
    render(
      <MockChartWrapper
        id='vwc'
        data={data}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={false}
      />,
    );
    const chartElement = await screen.findByTestId(/chart-container/i, { options: { name: '' } });
    expect(chartElement).toBeInTheDocument();
  });

  it('should render reset button', async () => {
    render(
      <MockChartWrapper
        id='vwc'
        data={data}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={false}
      />,
    );
    const resetBtnElement = await screen.findByLabelText(/Reset/i);
    expect(resetBtnElement).toBeInTheDocument();
  });

  it('should render box zoom button', async () => {
    render(
      <MockChartWrapper
        id='vwc'
        data={data}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={false}
      />,
    );
    const boxZoomBtnElement = await screen.findByLabelText(/^Zoom$/);
    expect(boxZoomBtnElement).toBeInTheDocument();
  });

  it('should render pan button', async () => {
    render(
      <MockChartWrapper
        id='vwc'
        data={data}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={false}
      />,
    );
    const panBtnElement = await screen.findByLabelText(/Pan/i);
    expect(panBtnElement).toBeInTheDocument();
  });

  it('should render zoom in button', async () => {
    render(
      <MockChartWrapper
        id='vwc'
        data={data}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={false}
      />,
    );
    const zoomInBtnElement = await screen.findByLabelText(/Zoom In/i);
    expect(zoomInBtnElement).toBeInTheDocument();
  });

  it('should render zoom out button', async () => {
    render(
      <MockChartWrapper
        id='vwc'
        data={data}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={false}
      />,
    );
    const zoomOutBtnElement = await screen.findByLabelText(/Zoom Out/i);
    expect(zoomOutBtnElement).toBeInTheDocument();
  });

  it('should render downsample button', async () => {
    render(
      <MockChartWrapper
        id='vwc'
        data={data}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={false}
      />,
    );
    const downsampleBtnElement = await screen.findByLabelText(/Downsample/i);
    expect(downsampleBtnElement).toBeInTheDocument();
  });

  it('should render fullscreen button', async () => {
    render(
      <MockChartWrapper
        id='vwc'
        data={data}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={false}
      />,
    );
    const fullscreenBtnElement = await screen.findByLabelText(/Fullscreen/i);
    expect(fullscreenBtnElement).toBeInTheDocument();
  });

  it('should render export button', async () => {
    render(
      <MockChartWrapper
        id='vwc'
        data={data}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={false}
      />,
    );
    const exportBtnElement = await screen.findByLabelText(/Export Chart/i);
    expect(exportBtnElement).toBeInTheDocument();
  });
});

describe('testing side button events', () => {
  it('should toggle zoom', async () => {
    const user = userEvent.setup();
    render(
      <MockChartWrapper
        id='vwc'
        data={data}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={false}
      />,
    );
    const chartElement = await screen.findByTestId(/chart-container/i);
    const zoomBtnElement = await screen.findByLabelText(/^Zoom$/);
    expect(ChartJS.getChart(chartElement).config.options.plugins.zoom.zoom.drag.enabled).toBe(false);
    await user.click(zoomBtnElement);
    expect(ChartJS.getChart(chartElement).config.options.plugins.zoom.zoom.drag.enabled).toBe(true);
  });

  it('should box zoom both axes and reset them', async () => {
    const user = userEvent.setup();
    render(
      <MockChartWrapper
        id='vwc'
        data={data}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={false}
      />,
    );
    const chart = ChartJS.getChart(await screen.findByTestId(/chart-container/i));
    chart.resize(400, 300);
    vi.spyOn(chart.canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 400,
      bottom: 300,
      width: 400,
      height: 300,
    });
    const before = {
      x: [chart.scales.x.min, chart.scales.x.max],
      vwcAxis: [chart.scales.vwcAxis.min, chart.scales.vwcAxis.max],
      ecAxis: [chart.scales.ecAxis.min, chart.scales.ecAxis.max],
    };

    await user.click(await screen.findByLabelText(/^Zoom$/));
    const { left, top } = chart.chartArea;
    fireEvent.mouseDown(chart.canvas, { clientX: left + 50, clientY: top + 50, button: 0 });
    fireEvent.mouseMove(chart.canvas, { clientX: left + 200, clientY: top + 150, button: 0 });
    fireEvent.mouseUp(chart.canvas.ownerDocument, { clientX: left + 200, clientY: top + 150, button: 0 });

    for (const axis of ['x', 'vwcAxis', 'ecAxis']) {
      expect([chart.scales[axis].min, chart.scales[axis].max]).not.toEqual(before[axis]);
    }

    await user.click(await screen.findByLabelText(/^Reset$/));
    for (const axis of ['x', 'vwcAxis', 'ecAxis']) {
      expect([chart.scales[axis].min, chart.scales[axis].max]).toEqual(before[axis]);
    }
  });

  it('should keep the value axes when the box zoom drag is flat', async () => {
    const user = userEvent.setup();
    render(
      <MockChartWrapper
        id='vwc'
        data={data}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={false}
      />,
    );
    const chart = ChartJS.getChart(await screen.findByTestId(/chart-container/i));
    chart.resize(400, 300);
    vi.spyOn(chart.canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 400,
      bottom: 300,
      width: 400,
      height: 300,
    });
    const before = {
      x: [chart.scales.x.min, chart.scales.x.max],
      vwcAxis: [chart.scales.vwcAxis.min, chart.scales.vwcAxis.max],
      ecAxis: [chart.scales.ecAxis.min, chart.scales.ecAxis.max],
    };
    const drag = (fromX, fromY, toX, toY) => {
      fireEvent.mouseDown(chart.canvas, { clientX: fromX, clientY: fromY, button: 0 });
      fireEvent.mouseMove(chart.canvas, { clientX: toX, clientY: toY, button: 0 });
      fireEvent.mouseUp(chart.canvas.ownerDocument, { clientX: toX, clientY: toY, button: 0 });
    };

    await user.click(await screen.findByLabelText(/^Zoom$/));
    const { left, top } = chart.chartArea;
    drag(left + 50, top + 100, left + 200, top + 100);

    expect([chart.scales.x.min, chart.scales.x.max]).not.toEqual(before.x);
    expect([chart.scales.vwcAxis.min, chart.scales.vwcAxis.max]).toEqual(before.vwcAxis);
    expect([chart.scales.ecAxis.min, chart.scales.ecAxis.max]).toEqual(before.ecAxis);

    drag(left + 20, top + 20, left + 200, top + 150);
    const zoomedVwc = [chart.scales.vwcAxis.min, chart.scales.vwcAxis.max];
    drag(left + 20, top + 60, left + 200, top + 60);

    expect([chart.scales.vwcAxis.min, chart.scales.vwcAxis.max]).toEqual(zoomedVwc);
    expect(chart.getInitialScaleBounds().vwcAxis).toEqual({ min: before.vwcAxis[0], max: before.vwcAxis[1] });

    await user.click(await screen.findByLabelText(/^Reset$/));
    for (const axis of ['x', 'vwcAxis', 'ecAxis']) {
      expect([chart.scales[axis].min, chart.scales[axis].max]).toEqual(before[axis]);
    }
  });

  it('should toggle pan', async () => {
    const user = userEvent.setup();
    render(
      <MockChartWrapper
        id='vwc'
        data={data}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={false}
      />,
    );
    const chartElement = await screen.findByTestId(/chart-container/i);
    const panBtnElement = await screen.findByLabelText(/^Pan$/);
    expect(ChartJS.getChart(chartElement).options.plugins.zoom.pan.enabled).toBe(true);
    await user.click(panBtnElement);
    expect(ChartJS.getChart(chartElement).options.plugins.zoom.pan.enabled).toBe(false);
  });

  it('should untoggle pan when zoom is clicked', async () => {
    const user = userEvent.setup();
    render(
      <MockChartWrapper
        id='vwc'
        data={data}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={false}
      />,
    );
    const chartElement = await screen.findByTestId(/chart-container/i);
    const zoomBtnElement = await screen.findByLabelText(/^Zoom$/);
    expect(ChartJS.getChart(chartElement).options.plugins.zoom.pan.enabled).toBe(true);
    expect(ChartJS.getChart(chartElement).config.options.plugins.zoom.zoom.drag.enabled).toBe(false);
    await user.click(zoomBtnElement);
    expect(ChartJS.getChart(chartElement).config.options.plugins.zoom.zoom.drag.enabled).toBe(true);
    expect(ChartJS.getChart(chartElement).options.plugins.zoom.pan.enabled).toBe(false);
  });

  it('should untoggle zoom when pan is clicked', async () => {
    const user = userEvent.setup();
    render(
      <MockChartWrapper
        id='vwc'
        data={data}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={false}
      />,
    );
    const chartElement = await screen.findByTestId(/chart-container/i);
    const panBtnElement = await screen.findByLabelText(/^Pan$/);
    const zoomBtnElement = await screen.findByLabelText(/^Zoom$/);
    expect(ChartJS.getChart(chartElement).options.plugins.zoom.pan.enabled).toBe(true);
    expect(ChartJS.getChart(chartElement).config.options.plugins.zoom.zoom.drag.enabled).toBe(false);
    await user.click(zoomBtnElement);
    expect(ChartJS.getChart(chartElement).config.options.plugins.zoom.zoom.drag.enabled).toBe(true);
    expect(ChartJS.getChart(chartElement).options.plugins.zoom.pan.enabled).toBe(false);
    await user.click(panBtnElement);
    expect(ChartJS.getChart(chartElement).config.options.plugins.zoom.zoom.drag.enabled).toBe(false);
    expect(ChartJS.getChart(chartElement).options.plugins.zoom.pan.enabled).toBe(true);
  });

  it('should zoom in chart by 1.1', async () => {
    const user = userEvent.setup();
    render(
      <MockChartWrapper
        id='vwc'
        data={data}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={false}
      />,
    );
    const chartElement = await screen.findByTestId(/chart-container/i);
    const zoomInBtnElement = await screen.findByLabelText(/Zoom In/i);
    expect(ChartJS.getChart(chartElement).getZoomLevel()).toBe(1);
    await user.click(zoomInBtnElement);
    expect(ChartJS.getChart(chartElement).getZoomLevel()).toBe(1.1);
    expect(ChartJS.getChart(chartElement).scales.x.max).toBe(lastX);
  });

  it('should zoom in towards the latest data point when the axis ends after it', async () => {
    const user = userEvent.setup();
    const options = {
      ...chartOptions,
      scales: { ...chartOptions.scales, x: { ...chartOptions.scales.x, max: lastX + 10 * HOUR } },
    };
    render(<ChartWrapper id='vwc' data={data} options={options} stream={false} />);
    const chartElement = await screen.findByTestId(/chart-container/i);
    await user.click(await screen.findByLabelText(/Zoom In/i));
    expect(ChartJS.getChart(chartElement).scales.x.max).toBe(lastX);
    expect(ChartJS.getChart(chartElement).scales.x.min).toBeCloseTo(lastX - (lastX - firstX) / 1.1);
  });

  it('should zoom in on the latest data point when the view is past it', async () => {
    const user = userEvent.setup();
    const options = {
      ...chartOptions,
      scales: { ...chartOptions.scales, x: { ...chartOptions.scales.x, min: lastX + HOUR, max: lastX + 10 * HOUR } },
    };
    render(<ChartWrapper id='vwc' data={data} options={options} stream={false} />);
    const chartElement = await screen.findByTestId(/chart-container/i);
    await user.click(await screen.findByLabelText(/Zoom In/i));
    expect(ChartJS.getChart(chartElement).scales.x.max).toBe(lastX);
    expect(ChartJS.getChart(chartElement).scales.x.min).toBeCloseTo(lastX - (9 * HOUR) / 1.1);
  });

  it('should zoom in by the zoom factor when the latest data point is near the left edge', async () => {
    const user = userEvent.setup();
    const options = {
      ...chartOptions,
      scales: { ...chartOptions.scales, x: { ...chartOptions.scales.x, min: lastX - HOUR, max: lastX + 10 * HOUR } },
    };
    render(<ChartWrapper id='vwc' data={data} options={options} stream={false} />);
    const chartElement = await screen.findByTestId(/chart-container/i);
    await user.click(await screen.findByLabelText(/Zoom In/i));
    expect(ChartJS.getChart(chartElement).scales.x.max).toBe(lastX);
    expect(ChartJS.getChart(chartElement).scales.x.min).toBeCloseTo(lastX - (11 * HOUR) / 1.1);
  });

  it('should zoom in on a single data point', async () => {
    const user = userEvent.setup();
    const singlePoint = { datasets: [{ ...data.datasets[0], data: [data.datasets[0].data[0]] }] };
    const options = {
      ...chartOptions,
      scales: { ...chartOptions.scales, x: { ...chartOptions.scales.x, min: firstX - HOUR, max: firstX + HOUR } },
    };
    render(<ChartWrapper id='vwc' data={singlePoint} options={options} stream={false} />);
    const chartElement = await screen.findByTestId(/chart-container/i);
    await user.click(await screen.findByLabelText(/Zoom In/i));
    expect(ChartJS.getChart(chartElement).scales.x.max).toBe(firstX);
    expect(ChartJS.getChart(chartElement).scales.x.min).toBeCloseTo(firstX - (2 * HOUR) / 1.1);
  });

  it('should zoom chart out by .9', async () => {
    const user = userEvent.setup();
    render(
      <MockChartWrapper
        id='vwc'
        data={data}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={false}
      />,
    );
    const chartElement = await screen.findByTestId(/chart-container/i);
    const zoomOutBtnElement = await screen.findByLabelText(/Zoom Out/i);
    expect(ChartJS.getChart(chartElement).getZoomLevel()).toBe(1);
    await user.click(zoomOutBtnElement);
    expect(ChartJS.getChart(chartElement).getZoomLevel()).toBe(0.9);
    expect(ChartJS.getChart(chartElement).scales.x.max).toBe(lastX);
  });

  it('should not zoom when the chart has no data', async () => {
    const user = userEvent.setup();
    render(
      <MockChartWrapper
        id='vwc'
        data={{ datasets: [] }}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={false}
      />,
    );
    const chartElement = await screen.findByTestId(/chart-container/i);
    await user.click(await screen.findByLabelText(/Zoom In/i));
    expect(ChartJS.getChart(chartElement).getZoomLevel()).toBe(1);
  });

  it('should reset chart zoom', async () => {
    const user = userEvent.setup();
    render(
      <MockChartWrapper
        id='vwc'
        data={data}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={false}
      />,
    );
    const chartElement = await screen.findByTestId(/chart-container/i);
    const resetBtnElement = await screen.findByLabelText(/^Reset$/);
    const zoomInBtnElement = await screen.findByLabelText(/^Zoom In$/);
    expect(ChartJS.getChart(chartElement).getZoomLevel()).toBe(1);
    expect(ChartJS.getChart(chartElement).scales.x.min).toBe(firstX);
    expect(ChartJS.getChart(chartElement).scales.x.max).toBe(lastX);
    expect(ChartJS.getChart(chartElement).options.plugins.zoom.pan.enabled).toBe(true);
    await user.click(zoomInBtnElement);
    await user.click(zoomInBtnElement);
    await user.click(zoomInBtnElement);
    expect(ChartJS.getChart(chartElement).getZoomLevel()).toBe(1.33);
    expect(ChartJS.getChart(chartElement).scales.x.min).toBeCloseTo(lastX - (lastX - firstX) / 1.1 ** 3);
    expect(ChartJS.getChart(chartElement).scales.x.max).toBe(lastX);
    await user.click(resetBtnElement);
    expect(ChartJS.getChart(chartElement).getZoomLevel()).toBe(1);
    expect(ChartJS.getChart(chartElement).scales.x.min).toBe(firstX);
    expect(ChartJS.getChart(chartElement).scales.x.max).toBe(lastX);
  });

  it('should toggle fullscreen modal', async () => {
    const user = userEvent.setup();
    render(
      <MockChartWrapper
        id='vwc'
        data={data}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={false}
      />,
    );
    const fullscreenBtnElement = await screen.findByLabelText(/Fullscreen/i);
    let fullscreenModalElement = await screen.queryByTestId(/^fullscreen-modal$/);
    expect(fullscreenModalElement).not.toBeInTheDocument();
    await user.click(fullscreenBtnElement);
    fullscreenModalElement = await screen.queryByTestId(/^fullscreen-modal$/);
    expect(fullscreenModalElement).toBeInTheDocument();
  });

  it('should trigger chart export', async () => {
    const user = userEvent.setup();
    const createElementSpy = vi.spyOn(document, 'createElement');
    const appendChildSpy = vi.spyOn(document.body, 'appendChild');
    const removeChildSpy = vi.spyOn(document.body, 'removeChild');

    render(
      <MockChartWrapper
        id='vwc'
        data={data}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={false}
      />,
    );

    const exportBtnElement = await screen.findByLabelText(/Export Chart/i);
    await user.click(exportBtnElement);

    expect(createElementSpy).toHaveBeenCalledWith('a');
    expect(appendChildSpy).toHaveBeenCalled();
    expect(removeChildSpy).toHaveBeenCalled();

    createElementSpy.mockRestore();
    appendChildSpy.mockRestore();
    removeChildSpy.mockRestore();
  });

  it('should call onResampleChange when resample option is selected', async () => {
    const user = userEvent.setup();
    const mockOnResampleChange = vi.fn();

    render(
      <ChartWrapper
        id='vwc'
        data={data}
        options={chartOptions}
        stream={false}
        onResampleChange={mockOnResampleChange}
      />,
    );

    const downsampleBtnElement = await screen.findByLabelText(/Downsample/i);
    await user.click(downsampleBtnElement);

    const hourlyMenuItem = await screen.findByText('Hourly');
    await user.click(hourlyMenuItem);

    expect(mockOnResampleChange).toHaveBeenCalledWith('hour');
  });

  it('should call onResampleChange with none', async () => {
    const user = userEvent.setup();
    const mockOnResampleChange = vi.fn();

    render(
      <ChartWrapper
        id='vwc2'
        data={data}
        options={chartOptions}
        stream={false}
        onResampleChange={mockOnResampleChange}
      />,
    );

    const downsampleBtnElement = await screen.findByLabelText(/Downsample/i);
    await user.click(downsampleBtnElement);

    const noneMenuItem = await screen.findByText('None');
    await user.click(noneMenuItem);

    expect(mockOnResampleChange).toHaveBeenCalledWith('none');
  });

  it('should call onResampleChange with day', async () => {
    const user = userEvent.setup();
    const mockOnResampleChange = vi.fn();

    render(
      <ChartWrapper
        id='vwc3'
        data={data}
        options={chartOptions}
        stream={false}
        onResampleChange={mockOnResampleChange}
      />,
    );

    const downsampleBtnElement = await screen.findByLabelText(/Downsample/i);
    await user.click(downsampleBtnElement);

    const dailyMenuItem = await screen.findByText('Daily');
    await user.click(dailyMenuItem);

    expect(mockOnResampleChange).toHaveBeenCalledWith('day');
  });

  it('marks the resample prop as the selected downsample option', async () => {
    const user = userEvent.setup();

    render(
      <ChartWrapper
        id='vwc-none'
        data={data}
        options={chartOptions}
        stream={false}
        resample='none'
      />,
    );

    const downsampleBtnElement = await screen.findByLabelText(/Downsample/i);
    await user.click(downsampleBtnElement);

    const noneMenuItems = await screen.findAllByText('None');
    const selected = noneMenuItems.some((item) => item.closest('.Mui-selected'));
    expect(selected).toBe(true);
  });

  it('should show all resample menu items', async () => {
    const user = userEvent.setup();

    render(
      <ChartWrapper
        id='vwc4'
        data={data}
        options={chartOptions}
        stream={false}
      />,
    );

    const downsampleBtnElement = await screen.findByLabelText(/Downsample/i);
    await user.click(downsampleBtnElement);

    expect(screen.getByText('None')).toBeInTheDocument();
    expect(screen.getByText('Hourly')).toBeInTheDocument();
    expect(screen.getByText('Daily')).toBeInTheDocument();
  });
});

//** Clicks a legend label the same way Chart.js does, by calling the legend onClick option */
function clickLegendLabel(chart, datasetIndex) {
  const legendItem = chart.legend.legendItems.find((item) => item.datasetIndex === datasetIndex);
  act(() => {
    chart.options.plugins.legend.onClick.call(chart.legend, {}, legendItem, chart.legend);
  });
}

describe('legend state in fullscreen', () => {
  it('keeps hidden legend labels hidden when entering and leaving fullscreen', async () => {
    const user = userEvent.setup();
    render(
      <MockChartWrapper
        id='vwc'
        data={data}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={false}
      />,
    );
    const chartElement = await screen.findByTestId(/chart-container/i);
    const chart = ChartJS.getChart(chartElement);

    // hide the first dataset in the normal chart
    clickLegendLabel(chart, 0);
    expect(chart.isDatasetVisible(0)).toBe(false);
    expect(chart.isDatasetVisible(1)).toBe(true);

    // the fullscreen chart starts with the same dataset hidden
    await user.click(await screen.findByLabelText(/Fullscreen/i));
    const fullscreenChart = ChartJS.getChart(screen.getByTestId('fullscreen-modal').querySelector('canvas'));
    expect(fullscreenChart.isDatasetVisible(0)).toBe(false);
    expect(fullscreenChart.isDatasetVisible(1)).toBe(true);

    // showing it again in fullscreen also shows it in the normal chart
    clickLegendLabel(fullscreenChart, 0);
    expect(fullscreenChart.isDatasetVisible(0)).toBe(true);
    expect(chart.isDatasetVisible(0)).toBe(true);
  });

  it('keeps the zoom level when a legend label is clicked', async () => {
    const user = userEvent.setup();
    render(
      <MockChartWrapper
        id='vwc'
        data={data}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={false}
      />,
    );
    const chartElement = await screen.findByTestId(/chart-container/i);
    const chart = ChartJS.getChart(chartElement);
    await user.click(await screen.findByLabelText(/^Zoom In$/));
    expect(chart.getZoomLevel()).toBe(1.11);
    const xMax = chart.scales.x.max;

    clickLegendLabel(chart, 1);
    expect(chart.isDatasetVisible(1)).toBe(false);
    expect(chart.getZoomLevel()).toBe(1.11);
    expect(chart.scales.x.max).toBe(xMax);
  });

  it.each([true, false])('keeps hidden legend labels hidden when new data arrives (stream: %s)', async (stream) => {
    const { rerender } = render(
      <MockChartWrapper
        id='vwc'
        data={data}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={stream}
      />,
    );
    const chartElement = await screen.findByTestId(/chart-container/i);
    const chart = ChartJS.getChart(chartElement);
    clickLegendLabel(chart, 0);
    expect(chart.isDatasetVisible(0)).toBe(false);

    const streamedData = {
      ...data,
      datasets: data.datasets.map((dataset) => ({
        ...dataset,
        data: [...dataset.data, { x: 1717192800000, y: dataset.data[dataset.data.length - 1].y }],
      })),
    };
    rerender(
      <MockChartWrapper
        id='vwc'
        data={streamedData}
        streamChartOptions={streamChartOptions}
        chartOptions={chartOptions}
        stream={stream}
      />,
    );
    expect(chart.data.datasets[0].data).toHaveLength(data.datasets[0].data.length + 1);
    expect(chart.isDatasetVisible(0)).toBe(false);
    expect(chart.isDatasetVisible(1)).toBe(true);
  });
});
